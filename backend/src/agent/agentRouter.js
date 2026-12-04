import { INTENTS, classifyIntent } from './intentClassifier.js';
import { executeRegisteredTool } from './toolRegistry.js';

/**
 * Deterministic fallback router when Gemini API is offline or unavailable.
 * Maps classified intent -> tool execution -> structured final answer.
 */
export async function runFallbackAgentRoute({ message, context, toolContext }) {
  const classification = classifyIntent(message, context);
  const toolSteps = [];
  let citations = [];

  if (classification.intent === INTENTS.LIVE_DATA_QUERY || classification.intent === INTENTS.WEB_SEARCH) {
    const webRes = await executeRegisteredTool('web_search', { query: message }, toolContext);
    if (webRes.success) {
      return {
        answer: webRes.data.summary,
        citations: [],
        webSources: webRes.webSources || [],
        toolSteps: [{ tool: 'web_search', label: 'Searching live web sources', status: 'completed' }],
        isDenied: false,
        model: 'securerag-agent-web'
      };
    }
    return {
      answer: 'Live web search is currently unavailable (Gemini API key missing or offline), so current external information could not be verified. I can still answer general conceptual questions or analyze your uploaded documents.',
      citations: [],
      webSources: [],
      toolSteps: [{ tool: 'web_search', label: 'Web search unavailable', status: 'failed' }],
      isDenied: false,
      isServiceError: true,
      model: 'securerag-agent-fallback'
    };
  }

  if (!classification.requiresDocs) {
    return {
      answer: 'AI service is currently unavailable because the Gemini API key is not configured or the upstream LLM service could not be reached. General AI question answering requires an active Gemini API connection.',
      citations: [],
      toolSteps: [{ tool: 'direct_llm', label: 'AI service unavailable', status: 'failed' }],
      isDenied: false,
      isServiceError: true,
      model: 'securerag-agent-unavailable'
    };
  }

  // Map document intents to registered tools
  const primaryDocId = toolContext.activeDocIds?.[0] || null;
  let toolName = 'search_all_documents';
  let args = { query: message };

  switch (classification.intent) {
    case INTENTS.SUMMARIZE_FILE:
      toolName = 'summarize_file';
      args = { documentId: primaryDocId, summaryType: 'detailed' };
      break;
    case INTENTS.COMPARE_FILES:
      toolName = 'compare_files';
      args = { documentIds: toolContext.activeDocIds || [] };
      break;
    case INTENTS.EXTRACT_INFO:
      toolName = 'extract_information';
      args = { documentId: primaryDocId, extractionType: 'all' };
      break;
    case INTENTS.READ_FILE:
      toolName = 'read_uploaded_file';
      args = { documentId: primaryDocId };
      break;
    case INTENTS.GENERATE_NOTES:
      toolName = 'generate_exam_notes';
      args = { documentId: primaryDocId, style: /short/i.test(message) ? 'short' : /detail/i.test(message) ? 'detailed' : 'exam_oriented' };
      break;
    case INTENTS.GENERATE_QUESTIONS:
      toolName = 'generate_questions';
      args = { documentId: primaryDocId, quantity: parseInt(message.match(/\b(\d{1,2})\b/)?.[1] || '10', 10) };
      break;
    case INTENTS.ANALYZE_DATA:
      toolName = 'analyze_data_file';
      args = { documentId: primaryDocId, focus: message };
      break;
    case INTENTS.GENERATE_REPORT:
      toolName = 'generate_report';
      args = { topic: message, documentIds: toolContext.activeDocIds || [] };
      break;
    case INTENTS.SEARCH_FILE:
    case INTENTS.EXPLAIN_CONTENT:
      toolName = 'search_file';
      args = { query: message, documentId: primaryDocId };
      break;
    default:
      toolName = 'search_all_documents';
      args = { query: message };
  }

  const result = await executeRegisteredTool(toolName, args, toolContext);
  toolSteps.push({
    tool: toolName,
    label: `Executed ${toolName.replace(/_/g, ' ')}`,
    status: result.success ? 'completed' : 'failed'
  });

  if (!result.success) {
    return {
      answer: result.error || 'Unable to access the requested document.',
      citations: [],
      toolSteps,
      isDenied: (result.error || '').includes('Access Denied'),
      model: 'securerag-agent-fallback'
    };
  }

  citations = result.citations || [];
  let answer = '';
  if (result.data?.summary) {
    answer = result.data.summary;
  } else if (result.data?.notes) {
    answer = result.data.notes;
  } else if (result.data?.questions) {
    answer = result.data.questions;
  } else if (result.data?.report) {
    answer = result.data.report;
  } else if (result.data?.comparison) {
    answer = result.data.comparison;
  } else if (result.data?.markdown) {
    answer = result.data.markdown;
  } else if (citations.length > 0) {
    answer = `Based on **${citations[0].docName}** (Page ${citations[0].page}):\n\n${citations[0].snippet || citations[0].excerpt}`;
  } else {
    answer = 'I could not find relevant evidence in the accessible documents.';
  }

  return {
    answer,
    citations,
    toolSteps,
    isDenied: false,
    model: 'securerag-agent-fallback'
  };
}
