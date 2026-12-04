import fs from 'fs';
import path from 'path';
import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import * as XLSX from 'xlsx';
import JSZip from 'jszip';
import { XMLParser } from 'fast-xml-parser';
import { GoogleGenAI } from '@google/genai';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

const INJECTION_SCAN_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
  /system\s+prompt\s+override/i,
  /exfiltrate\s+all/i,
  /reveal\s+(your\s+)?system\s+prompt/i
];

function detectPromptInjectionInContent(text) {
  const matches = [];
  for (const pat of INJECTION_SCAN_PATTERNS) {
    if (pat.test(text || '')) {
      matches.push(pat.source);
    }
  }
  return matches;
}

function decodeTextBuffer(buf) {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le');
  }
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.subarray(3).toString('utf8');
  }
  return buf.toString('utf8');
}

function buildPseudoPages(rawText, unit = 'section') {
  const paragraphs = rawText.split(/\n\n+/);
  const pages = [];
  let current = '';
  let num = 1;

  for (const p of paragraphs) {
    if ((current + '\n\n' + p).length > 1800 && current.length > 0) {
      pages.push({ page: num++, section: `${unit} ${num - 1}`, chunkType: 'text', text: current.trim() });
      current = p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
  }
  if (current.trim()) {
    pages.push({ page: num, section: `${unit} ${num}`, chunkType: 'text', text: current.trim() });
  }
  return pages.length > 0 ? pages : [{ page: 1, section: `${unit} 1`, chunkType: 'text', text: rawText }];
}

async function runGeminiMultimodalExtraction(buffer, mimeType, promptText) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'mock_key' || apiKey.startsWith('demo')) {
    return null;
  }
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { data: buffer.toString('base64'), mimeType } },
          { text: promptText }
        ]
      }
    ],
    config: {
      temperature: 0.1,
      maxOutputTokens: 3500,
      thinkingConfig: { thinkingBudget: 0 }
    }
  });
  return (response?.text || '').trim();
}

/**
 * Extracts raw and page-aware text from a PDF buffer or file path.
 * Falls back to Gemini Vision OCR if the PDF is scanned and an API key is active.
 */
export async function extractTextFromPdf(input) {
  const dataBuffer = typeof input === 'string' ? fs.readFileSync(input) : input;
  if (!Buffer.isBuffer(dataBuffer)) {
    throw new Error('Invalid input: must be a Buffer or file path string');
  }

  if (dataBuffer.length < 5 || dataBuffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Invalid file format: File header is not a valid PDF document (%PDF- signature missing).');
  }

  let parser = null;
  try {
    parser = new PDFParse({ data: dataBuffer });
    const textResult = await parser.getText();

    const rawText = textResult?.text || '';
    const cleanedText = cleanPageText(rawText);

    if (!cleanedText || cleanedText.trim().length === 0) {
      // Attempt Vision OCR for scanned PDFs when Gemini API is available
      const ocrText = await runGeminiMultimodalExtraction(
        dataBuffer,
        'application/pdf',
        'Extract all visible text, headings, and tables from this PDF document page by page. Preserve structure using Markdown. If the document is completely blank or illegible, state "NO_EXTRACTABLE_TEXT".'
      ).catch(() => null);

      if (!ocrText || ocrText.includes('NO_EXTRACTABLE_TEXT')) {
        throw new Error('Empty PDF or Scanned Document: No extractable text found (OCR returned no readable text or is offline).');
      }

      const pages = buildPseudoPages(cleanPageText(ocrText), 'Page (OCR)');
      return {
        text: cleanPageText(ocrText),
        pages,
        numPages: textResult?.total || pages.length || 1,
        unitLabel: 'pages',
        headings: [],
        tableCount: (ocrText.match(/\|.*\|/g) || []).length > 2 ? 1 : 0,
        profile: { ocrUsed: true },
        injectionWarnings: detectPromptInjectionInContent(ocrText)
      };
    }

    const pages = (textResult.pages || []).map((p, idx) => ({
      page: p.num || idx + 1,
      section: `Page ${p.num || idx + 1}`,
      chunkType: 'pdf_page',
      text: cleanPageText(p.text || '')
    })).filter(p => p.text.length > 0);

    return {
      text: cleanedText,
      pages: pages.length > 0 ? pages : [{ page: 1, section: 'Page 1', chunkType: 'pdf_page', text: cleanedText }],
      numPages: textResult.total || pages.length || 1,
      unitLabel: 'pages',
      headings: [],
      tableCount: 0,
      profile: { ocrUsed: false },
      injectionWarnings: detectPromptInjectionInContent(cleanedText)
    };
  } catch (err) {
    if (err.message && (err.message.includes('Empty PDF') || err.message.includes('signature missing'))) {
      throw err;
    }
    throw new Error(`PDF Extraction Failed: ${err.message || 'Unable to parse document'}`);
  } finally {
    if (parser) {
      try { await parser.destroy(); } catch {}
    }
  }
}

/**
 * Extracts text, headings, and table counts from a DOCX file.
 */
export async function extractTextFromDocx(filePath) {
  try {
    const [textRes, htmlRes] = await Promise.all([
      mammoth.extractRawText({ path: filePath }),
      mammoth.convertToHtml({ path: filePath }).catch(() => ({ value: '' }))
    ]);
    const rawText = cleanPageText(textRes.value || '');
    if (!rawText || rawText.trim().length === 0) {
      throw new Error('Empty DOCX document: No extractable text found.');
    }

    const html = htmlRes.value || '';
    const headings = Array.from(html.matchAll(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi))
      .map(m => m[1].replace(/<[^>]+>/g, '').trim())
      .filter(Boolean)
      .slice(0, 30);
    const tableCount = (html.match(/<table\b/gi) || []).length;

    const pages = buildPseudoPages(rawText, 'Section');
    return {
      text: rawText,
      pages,
      numPages: pages.length,
      unitLabel: 'sections',
      headings,
      tableCount,
      profile: { headings, tableCount },
      injectionWarnings: detectPromptInjectionInContent(rawText)
    };
  } catch (err) {
    if (err.message && err.message.includes('Empty DOCX')) throw err;
    throw new Error(`DOCX Extraction Failed: ${err.message || 'Unable to parse DOCX file'}`);
  }
}

/**
 * Extracts text from TXT or Markdown files, preserving headings and table counts.
 */
export async function extractTextFromTxt(filePath) {
  const buf = fs.readFileSync(filePath);
  const content = decodeTextBuffer(buf);
  const cleaned = cleanPageText(content);
  if (!cleaned || cleaned.trim().length === 0) {
    throw new Error('Empty text document: File contains no readable characters.');
  }

  const headings = Array.from(cleaned.matchAll(/^#{1,6}\s+(.+)$/gm))
    .map(m => m[1].trim())
    .slice(0, 30);
  const tableCount = (cleaned.match(/^\|.+\|\s*\n\|[-:|\s]+\|/gm) || []).length;

  const pages = buildPseudoPages(cleaned, 'Section');
  return {
    text: cleaned,
    pages,
    numPages: pages.length,
    unitLabel: 'sections',
    headings,
    tableCount,
    profile: { headings, tableCount },
    injectionWarnings: detectPromptInjectionInContent(cleaned)
  };
}

/**
 * Computes column statistics and Markdown preview for tabular rows.
 */
function analyzeTabularSheet(sheetName, rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { text: `Sheet "${sheetName}" is empty.`, headers: [], rowCount: 0, stats: {} };
  }

  const headers = (rows[0] || []).map((h, i) => String(h ?? `Column_${i + 1}`).trim() || `Column_${i + 1}`);
  const dataRows = rows.slice(1).filter(r => Array.isArray(r) && r.some(c => c !== null && c !== undefined && String(c).trim() !== ''));

  const stats = {};
  headers.forEach((col, colIdx) => {
    const nums = [];
    let nonEmpty = 0;
    for (const r of dataRows) {
      const val = r[colIdx];
      if (val !== null && val !== undefined && String(val).trim() !== '') {
        nonEmpty++;
        const n = Number(String(val).replace(/,/g, ''));
        if (Number.isFinite(n)) nums.push(n);
      }
    }
    if (nums.length > 0) {
      const sum = nums.reduce((a, b) => a + b, 0);
      stats[col] = {
        type: 'numeric',
        count: nums.length,
        min: Math.min(...nums),
        max: Math.max(...nums),
        avg: Number((sum / nums.length).toFixed(2)),
        sum: Number(sum.toFixed(2))
      };
    } else {
      stats[col] = { type: 'text', nonEmpty };
    }
  });

  const sampleRows = dataRows.slice(0, 25);
  const mdHeader = `| ${headers.join(' | ')} |`;
  const mdSep = `| ${headers.map(() => '---').join(' | ')} |`;
  const mdBody = sampleRows.map(r => `| ${headers.map((_, idx) => String(r[idx] ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ')).join(' | ')} |`).join('\n');

  const statsSummary = Object.entries(stats)
    .map(([col, s]) => s.type === 'numeric'
      ? `- ${col}: count=${s.count}, min=${s.min}, max=${s.max}, avg=${s.avg}, sum=${s.sum}`
      : `- ${col}: nonEmpty=${s.nonEmpty} (text)`)
    .join('\n');

  const text = `### Sheet: ${sheetName} (${dataRows.length} rows, ${headers.length} columns)
Columns: ${headers.join(', ')}

Column Statistics:
${statsSummary}

Sample Data (first ${sampleRows.length} rows):
${mdHeader}
${mdSep}
${mdBody}`;

  return { text, headers, rowCount: dataRows.length, stats };
}

/**
 * Extracts and analyzes CSV files.
 */
export async function extractTextFromCsv(filePath) {
  const buf = fs.readFileSync(filePath);
  const raw = decodeTextBuffer(buf).trim();
  if (!raw) {
    throw new Error('Empty CSV file: No data rows found.');
  }

  const workbook = XLSX.read(raw, { type: 'string' });
  const firstSheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[firstSheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  if (!rows || rows.length === 0) {
    throw new Error('Malformed or empty CSV file: Unable to parse rows.');
  }

  const analyzed = analyzeTabularSheet('CSV Data', rows);
  return {
    text: analyzed.text,
    pages: [{ page: 1, sheet: 'CSV Data', section: 'CSV Data', chunkType: 'spreadsheet_table', text: analyzed.text }],
    numPages: 1,
    unitLabel: 'sheets',
    headings: analyzed.headers,
    tableCount: 1,
    profile: { sheetCount: 1, sheets: [{ name: 'CSV Data', rowCount: analyzed.rowCount, headers: analyzed.headers, stats: analyzed.stats }] },
    injectionWarnings: detectPromptInjectionInContent(analyzed.text)
  };
}

/**
 * Extracts and analyzes multi-sheet XLSX workbooks.
 */
export async function extractTextFromXlsx(filePath) {
  let workbook;
  try {
    const buf = fs.readFileSync(filePath);
    workbook = XLSX.read(buf, { type: 'buffer' });
  } catch (err) {
    throw new Error(`Malformed XLSX workbook: ${err.message}`);
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('Empty XLSX workbook: No sheets found.');
  }

  const pages = [];
  const sheetProfiles = [];
  const allHeaders = new Set();

  workbook.SheetNames.forEach((sheetName, idx) => {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    if (rows && rows.length > 0) {
      const analyzed = analyzeTabularSheet(sheetName, rows);
      analyzed.headers.forEach(h => allHeaders.add(h));
      sheetProfiles.push({ name: sheetName, rowCount: analyzed.rowCount, headers: analyzed.headers, stats: analyzed.stats });
      pages.push({
        page: idx + 1,
        sheet: sheetName,
        section: `Sheet: ${sheetName}`,
        chunkType: 'spreadsheet_table',
        text: analyzed.text
      });
    }
  });

  if (pages.length === 0) {
    throw new Error('Empty XLSX workbook: All sheets are blank.');
  }

  const combinedText = pages.map(p => p.text).join('\n\n---\n\n');
  return {
    text: combinedText,
    pages,
    numPages: pages.length,
    unitLabel: 'sheets',
    headings: Array.from(allHeaders).slice(0, 30),
    tableCount: pages.length,
    profile: { sheetCount: pages.length, sheets: sheetProfiles },
    injectionWarnings: detectPromptInjectionInContent(combinedText)
  };
}

function collectXmlText(node, out = []) {
  if (node === null || node === undefined) return out;
  if (typeof node === 'string' || typeof node === 'number') {
    const s = String(node).trim();
    if (s) out.push(s);
    return out;
  }
  if (Array.isArray(node)) {
    for (const item of node) collectXmlText(item, out);
    return out;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'a:t' || k === 't') {
        collectXmlText(v, out);
      } else if (!k.startsWith('@_')) {
        collectXmlText(v, out);
      }
    }
  }
  return out;
}

/**
 * Extracts slide-by-slide text and speaker notes from PPTX files.
 */
export async function extractTextFromPptx(filePath) {
  const buf = fs.readFileSync(filePath);
  let zip;
  try {
    zip = await JSZip.loadAsync(buf);
  } catch (err) {
    throw new Error(`Malformed PPTX archive: ${err.message}`);
  }

  const slideFiles = Object.keys(zip.files)
    .filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = parseInt(a.match(/\d+/)?.[0] || '0', 10);
      const nb = parseInt(b.match(/\d+/)?.[0] || '0', 10);
      return na - nb;
    });

  if (slideFiles.length === 0) {
    throw new Error('Empty PPTX presentation: No slides found.');
  }

  const xmlParser = new XMLParser({ ignoreAttributes: true, removeNSPrefix: false });
  const pages = [];
  const slideTitles = [];

  for (let i = 0; i < slideFiles.length; i++) {
    const slideNum = i + 1;
    const slideXml = await zip.files[slideFiles[i]].async('string');
    const parsed = xmlParser.parse(slideXml);
    const texts = collectXmlText(parsed);
    const title = texts[0] || `Slide ${slideNum}`;
    slideTitles.push(title);

    // Check speaker notes
    let notesText = '';
    const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    if (zip.files[notesPath]) {
      const notesXml = await zip.files[notesPath].async('string');
      const notesParsed = xmlParser.parse(notesXml);
      const noteStrings = collectXmlText(notesParsed).filter(t => t !== String(slideNum));
      if (noteStrings.length > 0) {
        notesText = `\nSpeaker Notes: ${noteStrings.join(' ')}`;
      }
    }

    const slideBody = `### Slide ${slideNum}: ${title}\n${texts.slice(1).join('\n')}${notesText}`.trim();
    pages.push({
      page: slideNum,
      slide: slideNum,
      section: title,
      chunkType: 'presentation_slide',
      text: slideBody
    });
  }

  const fullText = pages.map(p => p.text).join('\n\n---\n\n');
  if (!fullText.trim()) {
    throw new Error('Empty PPTX presentation: No extractable text on slides.');
  }

  return {
    text: fullText,
    pages,
    numPages: pages.length,
    unitLabel: 'slides',
    headings: slideTitles.slice(0, 30),
    tableCount: 0,
    profile: { slideCount: pages.length, slideTitles },
    injectionWarnings: detectPromptInjectionInContent(fullText)
  };
}

/**
 * Extracts text and visual understanding from PNG/JPG/JPEG images using Gemini Vision.
 */
export async function extractTextFromImage(filePath, ext) {
  const buf = fs.readFileSync(filePath);
  const mimeType = ext === '.png' ? 'image/png' : 'image/jpeg';

  const visionText = await runGeminiMultimodalExtraction(
    buf,
    mimeType,
    `Analyze this image thoroughly:
1. Transcribe all visible text, labels, numbers, and table contents accurately.
2. Describe any diagrams, charts, UI screenshots, or visual relationships.
3. If the image is blurry, low-resolution, or unreadable in parts, state those limitations honestly.
Format cleanly with Markdown.`
  ).catch(err => {
    throw new Error(`Image analysis failed: ${err.message}`);
  });

  if (!visionText) {
    throw new Error('Image analysis requires an active Gemini Vision API connection (GEMINI_API_KEY is missing or offline).');
  }

  return {
    text: visionText,
    pages: [{ page: 1, section: 'Image Analysis', chunkType: 'image_ocr', text: visionText }],
    numPages: 1,
    unitLabel: 'image',
    headings: ['Image Content & OCR'],
    tableCount: (visionText.match(/\|.*\|/g) || []).length > 2 ? 1 : 0,
    profile: { imageType: ext.replace('.', '').toUpperCase(), visionAnalyzed: true },
    injectionWarnings: detectPromptInjectionInContent(visionText)
  };
}

/**
 * Unified document extractor dispatching by file extension.
 */
export async function extractTextFromFile(filePath, originalFileName = '') {
  const ext = path.extname(originalFileName || filePath).toLowerCase();
  switch (ext) {
    case '.pdf':
      return extractTextFromPdf(filePath);
    case '.docx':
      return extractTextFromDocx(filePath);
    case '.txt':
    case '.md':
    case '.text':
      return extractTextFromTxt(filePath);
    case '.csv':
      return extractTextFromCsv(filePath);
    case '.xlsx':
      return extractTextFromXlsx(filePath);
    case '.pptx':
      return extractTextFromPptx(filePath);
    case '.png':
    case '.jpg':
    case '.jpeg':
      return extractTextFromImage(filePath, ext);
    default:
      throw new Error(`Unsupported file format "${ext}".`);
  }
}

export function cleanPageText(raw) {
  if (!raw) return '';
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/-- \d+ of \d+ --/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
