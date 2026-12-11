import { GoogleGenAI } from '@google/genai';
import { TOOL_DEFINITIONS } from './toolRegistry.js';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
export const DEFAULT_MAX_PLAN_STEPS = parseInt(process.env.AGENT_MAX_PLAN_STEPS || '6', 10);

const VALID_STEP_STATUSES = new Set(['pending', 'running', 'completed', 'failed', 'skipped']);

/**
 * Determines whether a user request requires a structured multi-step task plan
 * versus ordinary single-turn QA or a single tool call.
 */
export function isMultiStepRequest(message, context = {}) {
  const text = (message || '').trim();
  if (!text) return false;
  const lower = text.toLowerCase();

  // Explicit single-turn opt-outs or simple conceptual questions
  if (text.length < 25 && !/\band\b|\bthen\b/i.test(lower)) {
    return false;
  }

  // Explicit multi-step sequencing cues
  const hasSequenceCue = /\b(step[- ]by[- ]step|first\b.*\bthen\b|and then|after that|followed by|multi[- ]step|workflow|break down.*into steps)\b/i.test(lower);

  // Count distinct capability intents requested in the same prompt
  const capabilities = [
    /\b(read|inspect|show contents)\b/i.test(lower),
    /\b(search|find|look up)\b.*\b(doc|file|policy|knowledge base|workspace)\b/i.test(lower),
    /\b(summariz|summary|overview|key points)\b/i.test(lower),
    /\b(compar|contrast|differences? between|versus|\bvs\b)\b/i.test(lower),
    /\b(extract|pull out|list all)\b/i.test(lower),
    /\b(analy[sz]e|trends?|statistics|csv|xlsx|spreadsheet|metrics)\b/i.test(lower),
    /\b(exam notes|study notes|revision notes|study guide)\b/i.test(lower),
    /\b(mcqs?|quiz|practice questions|exam questions)\b/i.test(lower),
    /\b(generate|write|create|draft|prepare)\b.*\breport\b/i.test(lower),
    !/\b(without web search|no web search|do not search the web|offline only)\b/i.test(lower) &&
      /\b(web|online|official documentation|latest|current version|internet)\b/i.test(lower)
  ].filter(Boolean).length;

  const hasConnector = /\b(and also|and then|then|plus|as well as|, and )\b/i.test(lower);

  if (hasSequenceCue && (capabilities >= 1 || hasConnector)) return true;
  if (capabilities >= 2 && hasConnector) return true;

  // Hybrid document + web research explicitly asking for both
  const hasDocRef = (context.activeDocIds?.length || 0) > 0 ||
    /\b(uploaded|attached|my|our)\s+(file|doc|document|report|pdf|csv|xlsx)\b/i.test(lower);
  const hasWebRef = !/\b(without web search|no web search|do not search the web|offline only)\b/i.test(lower) &&
    /\b(online|web|official|latest|current)\b/i.test(lower);

  if (hasDocRef && hasWebRef && /\b(compare|verify|check|against|with|and)\b/i.test(lower)) {
    return true;
  }

  return false;
}

/**
 * Validates a structured plan for:
 * - non-empty steps
 * - bounded step count (maxSteps)
 * - registered tools only (read-only / non-consequential)
 * - valid dependencies (no missing refs, no self-deps, no cycles)
 * - web search policy compliance
 */
export function validateTaskPlan(rawPlan, options = {}) {
  const maxSteps = Math.min(Math.max(1, Number(options.maxSteps) || DEFAULT_MAX_PLAN_STEPS), 12);
  const disableWebSearch = Boolean(options.disableWebSearch);

  if (!rawPlan || typeof rawPlan !== 'object' || !Array.isArray(rawPlan.steps) || rawPlan.steps.length === 0) {
    return { valid: false, error: 'Invalid task plan: plan must contain at least one step.' };
  }

  if (rawPlan.steps.length > maxSteps) {
    return {
      valid: false,
      error: `Task plan exceeds the maximum allowed limit of ${maxSteps} steps (received ${rawPlan.steps.length}).`
    };
  }

  const stepMap = new Map();
  const normalizedSteps = [];

  for (let i = 0; i < rawPlan.steps.length; i++) {
    const raw = rawPlan.steps[i];
    if (!raw || typeof raw !== 'object') {
      return { valid: false, error: `Invalid step at index ${i}.` };
    }

    const stepId = String(raw.stepId || `step_${i + 1}`).trim();
    if (!stepId || stepMap.has(stepId)) {
      return { valid: false, error: `Invalid or duplicate stepId "${stepId}".` };
    }

    const tool = raw.tool ? String(raw.tool).trim() : '';
    if (!tool || !TOOL_DEFINITIONS[tool]) {
      return {
        valid: false,
        error: `Unsupported or unregistered tool "${tool || 'none'}" in step "${stepId}".`
      };
    }

    if (disableWebSearch && tool === 'web_search') {
      return {
        valid: false,
        error: 'Plan includes web_search, which is disabled for this request.'
      };
    }

    const description = String(raw.description || TOOL_DEFINITIONS[tool].label || tool).trim().slice(0, 200);
    const dependencies = Array.isArray(raw.dependencies)
      ? Array.from(new Set(raw.dependencies.map(d => String(d).trim()).filter(Boolean)))
      : [];

    if (dependencies.includes(stepId)) {
      return { valid: false, error: `Invalid task plan: step "${stepId}" cannot depend on itself.` };
    }

    const status = VALID_STEP_STATUSES.has(raw.status) ? raw.status : 'pending';

    const step = {
      stepId,
      description,
      tool,
      args: raw.args && typeof raw.args === 'object' && !Array.isArray(raw.args) ? { ...raw.args } : {},
      dependencies,
      status,
      resultSummary: raw.resultSummary ? String(raw.resultSummary).slice(0, 500) : '',
      error: raw.error ? String(raw.error).slice(0, 300) : '',
      attempts: Number(raw.attempts) || 0,
      requiresApproval: Boolean(raw.requiresApproval),
      approved: Boolean(raw.approved)
    };

    stepMap.set(stepId, step);
    normalizedSteps.push(step);
  }

  // Verify all dependencies exist
  for (const step of normalizedSteps) {
    for (const dep of step.dependencies) {
      if (!stepMap.has(dep)) {
        return {
          valid: false,
          error: `Invalid task plan: step "${step.stepId}" references unknown dependency "${dep}".`
        };
      }
    }
  }

  // Topological sort (Kahn's algorithm) to detect cycles and compute safe execution order
  const inDegree = new Map();
  const dependents = new Map();
  for (const step of normalizedSteps) {
    inDegree.set(step.stepId, step.dependencies.length);
    dependents.set(step.stepId, []);
  }
  for (const step of normalizedSteps) {
    for (const dep of step.dependencies) {
      dependents.get(dep).push(step.stepId);
    }
  }

  const queue = normalizedSteps.filter(s => inDegree.get(s.stepId) === 0).map(s => s.stepId);
  const executionOrder = [];

  while (queue.length > 0) {
    const current = queue.shift();
    executionOrder.push(current);
    for (const nextId of dependents.get(current)) {
      const nextDeg = inDegree.get(nextId) - 1;
      inDegree.set(nextId, nextDeg);
      if (nextDeg === 0) {
        queue.push(nextId);
      }
    }
  }

  if (executionOrder.length !== normalizedSteps.length) {
    return {
      valid: false,
      error: 'Invalid task plan: circular dependency detected among steps.'
    };
  }

  return {
    valid: true,
    plan: {
      goal: String(rawPlan.goal || '').trim().slice(0, 300),
      steps: normalizedSteps,
      executionOrder
    }
  };
}

/**
 * Builds a deterministic multi-step plan from the user's request and active/authorized documents.
 * Used when Gemini planning is unavailable or returns an invalid plan.
 */
export function buildDeterministicPlan({
  message,
  authorizedDocs = [],
  activeDocIds = [],
  disableWebSearch = false,
  maxSteps = DEFAULT_MAX_PLAN_STEPS
}) {
  const text = (message || '').trim();
  const lower = text.toLowerCase();
  const primaryDocId = activeDocIds[0] || authorizedDocs[0]?._id || null;
  const docIdsForMulti = activeDocIds.length > 0
    ? activeDocIds
    : authorizedDocs.slice(0, 3).map(d => String(d._id));

  const steps = [];
  let idx = 1;
  const nextId = () => `step_${idx++}`;

  const wantsDataAnalysis = /\b(analy[sz]e|trends?|statistics|stats|csv|xlsx|spreadsheet|metrics)\b/i.test(lower);
  const wantsExtract = /\b(extract|pull out|list all)\b/i.test(lower);
  const wantsSummarize = /\b(summariz|summary|overview|key points|tl;?dr)\b/i.test(lower);
  const wantsCompare = /\b(compar|contrast|differences? between|versus|\bvs\b)\b/i.test(lower) && docIdsForMulti.length >= 2 && !/\b(online|web|official)\b/i.test(lower);
  const wantsDeepResearch = /\b(deep[_\s]research|contradictions?|cross[- ]source|verify claims)\b/i.test(lower);
  const wantsWeb = !disableWebSearch && /\b(web|online|official documentation|latest|current version|internet|recent sources)\b/i.test(lower);
  const wantsSearch = /\b(search|find|verify|check|according to|policies|requirements|what does)\b/i.test(lower);
  const wantsNotes = /\b(exam notes|study notes|revision notes|study guide)\b/i.test(lower);
  const wantsQuestions = /\b(mcqs?|quiz|practice questions|exam questions)\b/i.test(lower);
  const wantsReport = /\b(generate|write|create|draft|prepare)\b.*\breport\b/i.test(lower);

  let gatheringStepId = null;

  if (wantsDeepResearch) {
    const id = nextId();
    steps.push({
      stepId: id,
      description: 'Run multi-query deep research across documents and web sources',
      tool: 'deep_research',
      args: { topic: text.slice(0, 250), maxSubQueries: 2 },
      dependencies: []
    });
    gatheringStepId = id;
  } else if (wantsCompare) {
    const id = nextId();
    steps.push({
      stepId: id,
      description: 'Compare selected documents across key themes',
      tool: 'compare_files',
      args: { documentIds: docIdsForMulti.slice(0, 4) },
      dependencies: []
    });
    gatheringStepId = id;
  } else {
    if (wantsDataAnalysis && primaryDocId) {
      const id = nextId();
      steps.push({
        stepId: id,
        description: 'Analyze tabular data metrics and distributions',
        tool: 'analyze_data_file',
        args: { documentId: String(primaryDocId), focus: text.slice(0, 200) },
        dependencies: []
      });
      gatheringStepId = id;
    }

    if (wantsExtract && primaryDocId) {
      const id = nextId();
      steps.push({
        stepId: id,
        description: 'Extract structured entities and key items from document',
        tool: 'extract_information',
        args: { documentId: String(primaryDocId), extractionType: 'all' },
        dependencies: []
      });
      gatheringStepId = gatheringStepId || id;
    }

    if (wantsSummarize && primaryDocId) {
      const id = nextId();
      steps.push({
        stepId: id,
        description: 'Summarize the target document',
        tool: 'summarize_file',
        args: { documentId: String(primaryDocId), summaryType: 'detailed' },
        dependencies: []
      });
      gatheringStepId = gatheringStepId || id;
    }

    if (!gatheringStepId && (wantsSearch || primaryDocId)) {
      const id = nextId();
      if (primaryDocId) {
        steps.push({
          stepId: id,
          description: 'Search relevant passages in the target document',
          tool: 'search_file',
          args: { documentId: String(primaryDocId), query: text.slice(0, 250) },
          dependencies: []
        });
      } else {
        steps.push({
          stepId: id,
          description: 'Search accessible workspace documents',
          tool: 'search_all_documents',
          args: { query: text.slice(0, 250) },
          dependencies: []
        });
      }
      gatheringStepId = id;
    }
  }

  if (wantsWeb) {
    const id = nextId();
    steps.push({
      stepId: id,
      description: 'Search live web sources for current external information',
      tool: 'web_search',
      args: { query: text.slice(0, 250) },
      dependencies: []
    });
    gatheringStepId = gatheringStepId || id;
  }

  const gatherDeps = steps.map(s => s.stepId);

  if (wantsNotes && primaryDocId) {
    const id = nextId();
    steps.push({
      stepId: id,
      description: 'Generate structured study/exam notes from gathered content',
      tool: 'generate_exam_notes',
      args: {
        documentId: String(primaryDocId),
        style: /short/i.test(lower) ? 'short' : /detail/i.test(lower) ? 'detailed' : 'exam_oriented'
      },
      dependencies: gatherDeps.filter(d => d !== id)
    });
  }

  if (wantsQuestions && primaryDocId) {
    const id = nextId();
    const qty = parseInt(text.match(/\b(\d{1,2})\b/)?.[1] || '10', 10);
    steps.push({
      stepId: id,
      description: 'Generate practice questions from the document',
      tool: 'generate_questions',
      args: { documentId: String(primaryDocId), quantity: Math.min(Math.max(1, qty), 20) },
      dependencies: gatherDeps.filter(d => d !== id)
    });
  }

  if (wantsReport) {
    const id = nextId();
    steps.push({
      stepId: id,
      description: 'Compile structured report from gathered findings',
      tool: 'generate_report',
      args: {
        topic: text.slice(0, 250),
        documentIds: docIdsForMulti,
        reportType: wantsDataAnalysis ? 'data_analysis' : 'document_analysis'
      },
      dependencies: gatherDeps.filter(d => d !== id)
    });
  }

  if (steps.length === 0) {
    steps.push({
      stepId: 'step_1',
      description: 'Search accessible workspace documents',
      tool: 'search_all_documents',
      args: { query: text.slice(0, 250) },
      dependencies: []
    });
  }

  const boundedSteps = steps.slice(0, maxSteps);
  // Ensure dependencies only point to steps still in boundedSteps
  const validIds = new Set(boundedSteps.map(s => s.stepId));
  for (const s of boundedSteps) {
    s.dependencies = s.dependencies.filter(d => validIds.has(d));
  }

  return validateTaskPlan(
    {
      goal: text.slice(0, 250),
      steps: boundedSteps
    },
    { maxSteps, disableWebSearch }
  );
}

/**
 * Generates and validates a structured multi-step task plan.
 * Attempts Gemini JSON planning when available, falling back cleanly to deterministic planning.
 */
export async function createTaskPlan({
  message,
  authorizedDocs = [],
  activeDocIds = [],
  disableWebSearch = false,
  maxSteps = DEFAULT_MAX_PLAN_STEPS
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey !== 'mock_key' && !apiKey.startsWith('demo')) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const availableTools = Object.keys(TOOL_DEFINITIONS).filter(t => !(disableWebSearch && t === 'web_search'));
      const docCatalog = authorizedDocs
        .slice(0, 12)
        .map(d => `- id: "${d._id}", title: "${String(d.title || '').replace(/"/g, '')}", type: "${d.fileType}"`)
        .join('\n');

      const prompt = `You are a secure task planner. Break the user request into a minimal, bounded multi-step execution plan (maximum ${maxSteps} steps).
Available registered tools ONLY: ${availableTools.join(', ')}.
Active document IDs: ${activeDocIds.length > 0 ? activeDocIds.join(', ') : 'None'}.
Authorized documents:
${docCatalog || 'None'}

Rules:
- Use only registered tools from the list above.
- Avoid unnecessary steps and avoid web_search unless current external information is genuinely required${disableWebSearch ? ' (web_search is DISABLED)' : ''}.
- Dependencies must reference earlier stepId values without cycles.
- Output strict JSON matching:
{
  "goal": "short goal",
  "steps": [
    {
      "stepId": "step_1",
      "description": "short step description",
      "tool": "registered_tool_name",
      "args": {},
      "dependencies": []
    }
  ]
}

User request: ${message}`;

      const res = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          temperature: 0.1,
          maxOutputTokens: 1200,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 0 }
        }
      });

      const rawText = (res?.text || '').trim();
      if (rawText) {
        const parsed = JSON.parse(rawText);
        const validation = validateTaskPlan(parsed, { maxSteps, disableWebSearch });
        if (validation.valid) {
          return { ...validation, plannerMode: 'llm' };
        }
      }
    } catch {
      // Fall back cleanly to deterministic planner
    }
  }

  const deterministic = buildDeterministicPlan({
    message,
    authorizedDocs,
    activeDocIds,
    disableWebSearch,
    maxSteps
  });

  return { ...deterministic, plannerMode: 'deterministic' };
}
