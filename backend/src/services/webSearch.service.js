import { GoogleGenAI } from '@google/genai';
import net from 'net';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const WEB_SEARCH_TIMEOUT_MS = parseInt(process.env.WEB_SEARCH_TIMEOUT_MS || '15000', 10);
const MAX_WEB_SOURCES = 8;

const PRIVATE_HOSTNAME_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /\.internal$/i,
  /^metadata\.google\.internal$/i
];

function isPrivateOrReservedIp(ip) {
  if (!ip) return true;
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 10) return true;
    if (parts[0] === 127) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true; // link-local / cloud metadata
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const norm = ip.toLowerCase();
    if (norm === '::1' || norm === '::') return true;
    if (norm.startsWith('fc') || norm.startsWith('fd')) return true; // unique local
    if (norm.startsWith('fe80')) return true; // link-local
    return false;
  }
  return false;
}

/**
 * Validates external URLs: allows only public http(s) URLs and blocks localhost/private IP ranges (SSRF guard).
 */
export function isSafePublicHttpUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = (parsed.hostname || '').replace(/^\[|\]$/g, '');
    if (!host) return false;
    if (PRIVATE_HOSTNAME_PATTERNS.some(p => p.test(host))) {
      return false;
    }
    if (net.isIP(host) && isPrivateOrReservedIp(host)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Strips control characters and caps length on untrusted web text.
 */
export function sanitizeWebSnippet(text, maxLen = 400) {
  if (!text || typeof text !== 'string') return '';
  const cleaned = text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').trim();
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}...` : cleaned;
}

function classifySourceType(url, title = '') {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (/\.(gov|edu)$/.test(host) || /(^|\.)(docs\.|developer\.|react\.dev|mongodb\.com|nodejs\.org|python\.org|owasp\.org|nist\.gov|ietf\.org|w3\.org|github\.com)/.test(host)) {
      return 'official';
    }
    if (/official|documentation|docs/i.test(title)) {
      return 'official';
    }
  } catch {}
  return 'web';
}

export function assessSourceReliability(url, title = '') {
  const type = classifySourceType(url, title);
  if (type === 'official') {
    return { tier: 'high', sourceType: 'official', reason: 'Official documentation or authoritative domain (.gov/.edu/vendor docs)' };
  }
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (/\b(wikipedia\.org|arxiv\.org|ieee\.org|acm\.org|nature\.com|sciencedirect\.com|reuters\.com|apnews\.com|bbc\.)/.test(host)) {
      return { tier: 'medium', sourceType: 'web', reason: 'Established reference or peer-reviewed/major publication' };
    }
    if (/\b(medium\.com|reddit\.com|quora\.com|blogspot\.|wordpress\.)/.test(host)) {
      return { tier: 'low', sourceType: 'web', reason: 'Community/blog source; cross-verify with primary documentation' };
    }
  } catch {}
  return { tier: 'medium', sourceType: 'web', reason: 'General web source' };
}

function extractDomain(url, fallbackTitle = '') {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (host === 'vertexaisearch.cloud.google.com' && fallbackTitle) {
      return fallbackTitle;
    }
    return host;
  } catch {
    return fallbackTitle || 'web';
  }
}

/**
 * Executes a live web search using Gemini's native Google Search grounding tool.
 * Keeps all credentials server-side, enforces timeouts, validates source URLs, and never fabricates citations.
 */
export async function performWebSearch(query, options = {}) {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) {
    return { success: false, error: 'Search query must be a non-empty string.', sources: [] };
  }
  if (cleanQuery.length > 500) {
    return { success: false, error: 'Search query exceeds 500 character limit.', sources: [] };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'mock_key' || apiKey.startsWith('demo')) {
    return {
      success: false,
      error: 'Live web search is unavailable because GEMINI_API_KEY is not configured or is in offline/mock mode.',
      sources: []
    };
  }

  const timeoutMs = Number(options.timeoutMs) || WEB_SEARCH_TIMEOUT_MS;
  const ai = new GoogleGenAI({ apiKey });

  const searchPrompt = `Search the web for current, authoritative information on:
"${cleanQuery}"

Provide a concise, factual summary of the findings based on the search results, noting dates or version numbers only when explicitly present in the sources.`;

  try {
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Web search timed out after ${timeoutMs}ms`)), timeoutMs)
    );

    const apiPromise = ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: 'user', parts: [{ text: searchPrompt }] }],
      config: {
        temperature: 0.1,
        maxOutputTokens: 2048,
        thinkingConfig: { thinkingBudget: 0 },
        tools: [{ googleSearch: {} }]
      }
    });

    const response = await Promise.race([apiPromise, timeoutPromise]);
    const summaryText = sanitizeWebSnippet(response?.text || '', 3500);
    const grounding = response?.candidates?.[0]?.groundingMetadata;
    const rawChunks = grounding?.groundingChunks || [];
    const supports = grounding?.groundingSupports || [];

    // Map chunk index -> supporting snippet text
    const chunkSnippets = new Map();
    for (const sup of supports) {
      const segText = sup?.segment?.text;
      const indices = sup?.groundingChunkIndices || [];
      if (segText) {
        for (const idx of indices) {
          if (!chunkSnippets.has(idx)) {
            chunkSnippets.set(idx, sanitizeWebSnippet(segText, 240));
          }
        }
      }
    }

    const seenUrls = new Set();
    const sources = [];

    rawChunks.forEach((chunk, idx) => {
      const web = chunk?.web;
      const url = web?.uri;
      if (!url || !isSafePublicHttpUrl(url)) return;
      if (seenUrls.has(url)) return;
      seenUrls.add(url);

      const title = sanitizeWebSnippet(web?.title || extractDomain(url), 140);
      const reliability = assessSourceReliability(url, title);
      sources.push({
        title,
        url,
        domain: extractDomain(url, title),
        snippet: chunkSnippets.get(idx) || '',
        publishedDate: null, // Only set if verified; never fabricated
        sourceType: reliability.sourceType,
        reliability: reliability.tier
      });
    });

    const boundedSources = sources.slice(0, MAX_WEB_SOURCES);

    return {
      success: true,
      query: cleanQuery,
      summary: summaryText || (boundedSources.length > 0 ? 'Web search returned sources without summary text.' : 'No relevant live web results found.'),
      sources: boundedSources,
      searchQueriesExecuted: grounding?.webSearchQueries || [cleanQuery]
    };
  } catch (err) {
    const rawMsg = String(err?.message || 'Unknown error');
    const isQuota = err?.status === 429 || /RESOURCE_EXHAUSTED|exceeded your current quota/i.test(rawMsg);
    return {
      success: false,
      errorCode: isQuota ? 'QUOTA_EXCEEDED' : 'SEARCH_FAILED',
      error: isQuota
        ? 'Live web search quota/billing exhausted (429 RESOURCE_EXHAUSTED). Google Search Grounding requires active Gemini API quota/billing.'
        : `Live web search failed: ${rawMsg}`,
      sources: []
    };
  }
}
