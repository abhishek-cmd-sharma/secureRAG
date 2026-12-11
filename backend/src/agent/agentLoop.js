import { GoogleGenAI } from '@google/genai';
import { AGENT_SYSTEM_INSTRUCTION } from './agentPrompt.js';
import { TOOL_DEFINITIONS, getGeminiFunctionDeclarations, executeRegisteredTool } from './toolRegistry.js';
import { runFallbackAgentRoute } from './agentRouter.js';
import { classifyIntent, INTENTS } from './intentClassifier.js';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const MAX_TOOL_CALLS = parseInt(process.env.AGENT_MAX_TOOL_CALLS || '5', 10);
const MAX_EXECUTION_MS = parseInt(process.env.AGENT_MAX_EXECUTION_MS || '45000', 10);

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Executes a Gemini generateContent call with transient retry handling.
 */
async function callGeminiWithRetry(ai, params, maxRetries = 2) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      const isTransient = err.status === 503 || err.status === 429 ||
        err.message?.includes('high demand') || err.message?.includes('overloaded');
      if (isTransient && attempt < maxRetries) {
        await sleep((attempt + 1) * 1500);
        continue;
      }
      throw err;
    }
  }
}

/**
 * Runs the safe Gemini Function-Calling Agent Loop:
 * Context -> LLM Function Calling -> Tool Validation & RBAC -> Tool Execution -> Final Answer.
 */
export async function runAgentLoop({
  message,
  recentMessages = [],
  conversationSummary = '',
  authorizedDocs = [],
  activeDocIds = [],
  savedMemories = [],
  memoryEnabled = true,
  toolContext
}) {
  const startTime = Date.now();
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey === 'mock_key' || apiKey.startsWith('demo')) {
    return runFallbackAgentRoute({
      message,
      context: { selectedDocIds: activeDocIds, attachedDocIds: activeDocIds },
      toolContext
    });
  }

  const ai = new GoogleGenAI({ apiKey });
  const classification = classifyIntent(message, {
    selectedDocIds: activeDocIds,
    attachedDocIds: activeDocIds
  });
  const isPureGeneralQuery =
    classification.intent === INTENTS.GENERAL_QA &&
    !classification.requiresWeb &&
    activeDocIds.length === 0;

  const allDecls = getGeminiFunctionDeclarations();
  const functionDeclarations = isPureGeneralQuery
    ? []
    : (classification.intent === INTENTS.WEB_SEARCH && activeDocIds.length === 0)
      ? allDecls.filter(d => d.name === 'web_search')
      : allDecls;

  // Build context-aware preamble in strict priority order:
  // 1. User request (below), 2. Conversation summary/history, 3. Selected docs, 4. Authorized docs, 5. Saved memories (only if enabled)
  const contextHints = [];
  if (conversationSummary) {
    contextHints.push(`Conversation Summary: ${conversationSummary}`);
  }
  if (!isPureGeneralQuery) {
    if (activeDocIds.length > 0) {
      const activeNames = authorizedDocs
        .filter(d => activeDocIds.includes(String(d._id)))
        .map(d => `"${d.title}" (id: ${d._id}, type: ${d.fileType})`);
      if (activeNames.length > 0) {
        contextHints.push(`Active Conversation Documents: ${activeNames.join(', ')}`);
      }
    }
    if (authorizedDocs.length > 0) {
      const catalog = authorizedDocs.slice(0, 15).map(d => `- "${d.title}" (id: ${d._id}, type: ${d.fileType}, clearance: ${d.accessLevel})`).join('\n');
      contextHints.push(`Authorized Workspace Documents:\n${catalog}`);
    } else {
      contextHints.push('Authorized Workspace Documents: None currently uploaded.');
    }
  }
  if (memoryEnabled && Array.isArray(savedMemories) && savedMemories.length > 0) {
    const memoryLines = savedMemories.map(m => `- [${m.category}] ${m.title}: ${m.content}`).join('\n');
    contextHints.push(`User Saved Preferences & Memories (apply when helpful):\n${memoryLines}`);
  }

  const contents = [];
  for (const turn of recentMessages.slice(-6)) {
    contents.push({
      role: turn.sender === 'user' ? 'user' : 'model',
      parts: [{ text: (turn.text || '').substring(0, 2000) }]
    });
  }

  const currentTurnText = contextHints.length > 0
    ? `[Workspace Context]\n${contextHints.join('\n')}\n\n[User Request]\n${message}`
    : message;

  contents.push({ role: 'user', parts: [{ text: currentTurnText }] });

  const toolSteps = [];
  const collectedCitations = [];
  const collectedWebSources = [];
  const collectedDeliverables = [];
  let toolCallCount = 0;

  try {
    while (toolCallCount <= MAX_TOOL_CALLS) {
      if (Date.now() - startTime > MAX_EXECUTION_MS) {
        toolSteps.push({ tool: 'guardrail', label: 'Execution time limit reached', status: 'stopped' });
        break;
      }

      const requestConfig = {
        systemInstruction: AGENT_SYSTEM_INSTRUCTION,
        temperature: 0.2,
        maxOutputTokens: 4096,
        thinkingConfig: { thinkingBudget: 0 }
      };
      if (functionDeclarations.length > 0) {
        requestConfig.tools = [{ functionDeclarations }];
      }

      const response = await callGeminiWithRetry(ai, {
        model: GEMINI_MODEL,
        contents,
        config: requestConfig
      });

      const functionCalls = response?.functionCalls ||
        response?.candidates?.[0]?.content?.parts?.filter(p => p.functionCall)?.map(p => p.functionCall) ||
        [];

      if (functionCalls.length === 0) {
        const finalAnswer = (response?.text || '').trim();
        return {
          answer: finalAnswer || 'I was unable to generate a complete response. Please try rephrasing your request.',
          citations: deduplicateCitations(collectedCitations),
          webSources: deduplicateWebSources(collectedWebSources),
          deliverables: collectedDeliverables,
          toolSteps,
          isDenied: false,
          model: GEMINI_MODEL
        };
      }

      // Append model's tool-call turn to conversation history
      const modelContent = response?.candidates?.[0]?.content;
      if (modelContent) {
        contents.push(modelContent);
      } else {
        contents.push({
          role: 'model',
          parts: functionCalls.map(fc => ({ functionCall: fc }))
        });
      }

      const responseParts = [];
      for (const call of functionCalls) {
        if (toolCallCount >= MAX_TOOL_CALLS) {
          responseParts.push({
            functionResponse: {
              name: call.name,
              response: { success: false, error: 'Maximum tool call limit reached. Provide your final answer now using gathered information.' }
            }
          });
          continue;
        }

        toolCallCount++;
        const toolMeta = TOOL_DEFINITIONS[call.name];
        const stepLabel = toolMeta?.label || `Running ${call.name}`;

        let result;
        try {
          result = await executeRegisteredTool(call.name, call.args, toolContext);
        } catch (toolErr) {
          result = { success: false, error: toolErr.message || 'Tool execution error' };
        }

        toolSteps.push({
          tool: call.name,
          label: stepLabel,
          status: result.success ? 'completed' : 'failed'
        });

        if (Array.isArray(result.citations)) {
          collectedCitations.push(...result.citations);
        }
        if (Array.isArray(result.webSources)) {
          collectedWebSources.push(...result.webSources);
        }
        if (Array.isArray(result.deliverables)) {
          collectedDeliverables.push(...result.deliverables);
        }

        responseParts.push({
          functionResponse: {
            name: call.name,
            response: result.success ? result.data : { error: result.error }
          }
        });
      }

      contents.push({ role: 'user', parts: responseParts });

      if (toolCallCount >= MAX_TOOL_CALLS) {
        // Force final synthesis without tools on next turn
        const finalRes = await callGeminiWithRetry(ai, {
          model: GEMINI_MODEL,
          contents,
          config: {
            systemInstruction: AGENT_SYSTEM_INSTRUCTION,
            temperature: 0.2,
            maxOutputTokens: 4096,
            thinkingConfig: { thinkingBudget: 0 }
          }
        });
        return {
          answer: (finalRes?.text || '').trim() || 'Completed analysis within tool-call limits.',
          citations: deduplicateCitations(collectedCitations),
          webSources: deduplicateWebSources(collectedWebSources),
          toolSteps,
          isDenied: false,
          model: GEMINI_MODEL
        };
      }
    }

    return {
      answer: 'Agent execution reached its safety limit. Please narrow your request and try again.',
      citations: deduplicateCitations(collectedCitations),
      webSources: deduplicateWebSources(collectedWebSources),
      toolSteps,
      isDenied: false,
      model: GEMINI_MODEL
    };
  } catch (err) {
    console.warn(`[AgentLoop] Gemini call failed (${err.message}). Engaging fallback router.`);
    return runFallbackAgentRoute({
      message,
      context: { selectedDocIds: activeDocIds, attachedDocIds: activeDocIds },
      toolContext
    });
  }
}

function deduplicateWebSources(sources) {
  const seen = new Set();
  return sources.filter(s => {
    if (!s?.url || seen.has(s.url)) return false;
    seen.add(s.url);
    return true;
  }).slice(0, 10);
}

function deduplicateCitations(citations) {
  const seen = new Set();
  return citations.filter(c => {
    const key = `${c.documentId || c.docName}_${c.page}_${c.chunkId || ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
