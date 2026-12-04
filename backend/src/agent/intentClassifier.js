/**
 * Lightweight deterministic intent classifier for routing & offline/fallback execution.
 * Works alongside Gemini native function calling to provide context hints and fallback tool selection.
 */

export const INTENTS = {
  GENERAL_QA: 'general_qa',
  LIVE_DATA_QUERY: 'live_data_query',
  WEB_SEARCH: 'web_search',
  WEB_AND_DOC_COMPARE: 'web_and_doc_compare',
  SUMMARIZE_FILE: 'summarize_file',
  READ_FILE: 'read_file',
  SEARCH_FILE: 'search_file',
  SEARCH_ALL_DOCS: 'search_all_documents',
  COMPARE_FILES: 'compare_files',
  EXTRACT_INFO: 'extract_info',
  GENERATE_NOTES: 'generate_exam_notes',
  GENERATE_QUESTIONS: 'generate_questions',
  EXPLAIN_CONTENT: 'explain_content',
  ANALYZE_DATA: 'analyze_data_file',
  GENERATE_REPORT: 'generate_report'
};

/**
 * Classifies user request using explicit document context and linguistic cues.
 * @param {string} message
 * @param {{ attachedDocIds?: string[], selectedDocIds?: string[], hasAuthorizedDocs?: boolean }} context
 */
export function classifyIntent(message, context = {}) {
  const text = (message || '').trim();
  const lower = text.toLowerCase();
  const hasScopedDocs = (context.selectedDocIds?.length || 0) > 0 || (context.attachedDocIds?.length || 0) > 0;

  const noWebSearch = /\b(without web search|no web search|do not search the web|don't search online|offline only)\b/i.test(lower);
  const explicitWebCue = /\b(search the web|search online|look up online|find online|research\b.*\bonline|recent sources|current online|official documentation|latest news|latest developments|current version|what changed recently|current statistics)\b/i.test(lower);
  const freshnessCue = /\b(today'?s|current|latest|recent|recently|live|breaking news|2025|2026|right now|weather in|stock price|exchange rate)\b/i.test(lower);

  // 1. Web + Document comparison (e.g. "Compare my uploaded report with current online info")
  if (!noWebSearch && (explicitWebCue || freshnessCue) &&
      (hasScopedDocs || /\b(uploaded|my|attached)\s+(file|doc|document|report|pdf)\b/i.test(lower)) &&
      /\b(compare|contrast|vs|online|latest|current)\b/i.test(lower)) {
    return { intent: INTENTS.WEB_AND_DOC_COMPARE, requiresDocs: true, requiresWeb: true, confidence: 0.9 };
  }

  // 2. Live / Web search queries
  if (!noWebSearch && (explicitWebCue || (freshnessCue && !hasScopedDocs))) {
    return { intent: INTENTS.WEB_SEARCH, requiresDocs: false, requiresWeb: true, confidence: 0.88 };
  }

  // 2. Compare files
  if (/\b(compare|contrast|difference between|differences between|versus|vs\.?)\b/i.test(lower) &&
      (hasScopedDocs || /\b(file|files|doc|docs|document|documents|pdf|report|policy)\b/i.test(lower))) {
    return { intent: INTENTS.COMPARE_FILES, requiresDocs: true, confidence: 0.9 };
  }

  // 3. Summarize file
  if (/\b(summarize|summary|tl;?dr|overview of|key points of|key takeaways)\b/i.test(lower) &&
      (hasScopedDocs || /\b(this|the|uploaded|attached)?\s*(file|doc|document|pdf|docx|pptx|report|paper)\b/i.test(lower))) {
    return { intent: INTENTS.SUMMARIZE_FILE, requiresDocs: true, confidence: 0.9 };
  }

  // 4. Generate exam notes
  if (/\b(exam notes|study notes|study guide|revision notes|make\b.*\bnotes|create\b.*\bnotes|lecture notes|notes from)\b/i.test(lower)) {
    return { intent: INTENTS.GENERATE_NOTES, requiresDocs: hasScopedDocs, confidence: 0.88 };
  }

  // 5. Generate questions / MCQs / quiz
  if (/\b(mcqs?|multiple choice|quiz|practice questions|important questions|exam questions|viva|test me)\b/i.test(lower)) {
    return { intent: INTENTS.GENERATE_QUESTIONS, requiresDocs: hasScopedDocs, confidence: 0.88 };
  }

  // 6. Extract structured info
  if (/\b(extract|pull out|list all)\b.*\b(dates?|deadlines?|names?|requirements?|objectives?|risks?|technologies|tech stack|definitions?)\b/i.test(lower)) {
    return { intent: INTENTS.EXTRACT_INFO, requiresDocs: true, confidence: 0.85 };
  }

  // 7. Analyze spreadsheet / CSV / data file
  if (/\b(analyze|trends?|statistics|stats|columns?|rows?|chart|graph|visuali[sz]e|csv|xlsx|excel|spreadsheet)\b/i.test(lower) &&
      (hasScopedDocs || /\b(data|csv|xlsx|excel|sheet|table|file)\b/i.test(lower))) {
    return { intent: INTENTS.ANALYZE_DATA, requiresDocs: true, confidence: 0.85 };
  }

  // 8. Generate report (supports academic, business, data analysis, research, document analysis reports)
  if (/\b(generate|write|create|draft|prepare)\b.*\breport\b/i.test(lower) &&
      (hasScopedDocs || /\b(from|based on|using)\s+(the\s+|this\s+)?(file|document|docs|knowledge base)\b/i.test(lower))) {
    return { intent: INTENTS.GENERATE_REPORT, requiresDocs: true, confidence: 0.85 };
  }

  // 9. Explain content at difficulty level
  if (/\b(explain|simplify|break down)\b.*\b(beginner|intermediate|advanced|simple terms|eli5|like i'?m 5|for a student|in detail)\b/i.test(lower) && hasScopedDocs) {
    return { intent: INTENTS.EXPLAIN_CONTENT, requiresDocs: true, confidence: 0.82 };
  }

  // 10. Read file explicitly
  if (/\b(read|show contents of|what is inside|display)\s+(this|the|uploaded|attached)?\s*(file|document|pdf|doc)\b/i.test(lower)) {
    return { intent: INTENTS.READ_FILE, requiresDocs: true, confidence: 0.85 };
  }

  // 10b. Conversational follow-ups referencing prior assistant turns (do not force Qdrant unless docs are scoped)
  const conversationalFollowUp = /\b(explain (that|it) in simpler|give me an example|continue from where|compare the two things you mentioned|make it shorter|convert the above into a table|explain the (first|second|third|next|last) point)\b/i.test(lower);
  if (conversationalFollowUp && !hasScopedDocs && !/\b(file|pdf|doc|document|excel|csv|pptx|report)\b/i.test(lower)) {
    return { intent: INTENTS.GENERAL_QA, requiresDocs: false, confidence: 0.9 };
  }

  // 11. Explicit knowledge base / document / enterprise policy cues
  const explicitDocCue = /\b(in (the|this|my|our) (file|files|doc|docs|document|documents|pdf|policy|handbook|report|knowledge base|repository)|according to (the|my|our) (doc|docs|document|documents|file|files|pdf|report|policy)|uploaded (file|files|doc|docs|document|documents|pdf|report)|attached (file|files|doc|docs|document|documents)|same (file|document|documents|chapter)|uploaded earlier|my documents|our documents|knowledge base|repository)\b/i.test(lower);

  const enterprisePolicyCue = /\b(password rotation|rotation policy|company policy|employee handbook|code of conduct|project titan|disaster recovery|incident response|playbook|pto policy|remote work policy|benefits guide|hipaa|anti-money laundering|q3 executive|financial report|audit report|security spec)\b/i.test(lower);

  if (hasScopedDocs || explicitDocCue || enterprisePolicyCue) {
    return {
      intent: (context.selectedDocIds?.length === 1 || context.attachedDocIds?.length === 1)
        ? INTENTS.SEARCH_FILE
        : INTENTS.SEARCH_ALL_DOCS,
      requiresDocs: true,
      confidence: 0.85
    };
  }

  // 12. Default: General QA (handled directly by LLM without forcing Qdrant)
  return { intent: INTENTS.GENERAL_QA, requiresDocs: false, confidence: 0.85 };
}
