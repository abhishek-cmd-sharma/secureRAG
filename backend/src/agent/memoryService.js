import { Conversation } from '../models/Conversation.js';
import { Document } from '../models/Document.js';
import { User } from '../models/User.js';
import { UserMemory } from '../models/UserMemory.js';
import { GoogleGenAI } from '@google/genai';

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
const MAX_RECENT_TURNS = 8;
const SUMMARIZE_THRESHOLD = 14;

const SENSITIVE_MEMORY_PATTERNS = [
  /\b(password|passwd|pwd|secret|api[_\s-]?key|access[_\s-]?token|jwt[_\s-]?secret|private[_\s-]?key|credentials?)\b\s*[:=]?/i,
  /\bAIza[0-9A-Za-z\-_]{20,}\b/,
  /\bsk-[0-9A-Za-z]{16,}\b/,
  /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/i,
  /\b\d{3}-\d{2}-\d{4}\b/, // SSN
  /\b(?:\d[ -]*?){13,16}\b/, // Card number pattern
  /\b(ssn|social security|credit card|cvv|bank account|routing number|diagnosis|medical record|prescription)\b/i
];

/**
 * Privacy filter preventing secrets, credentials, or highly sensitive PII from being stored in persistent memory.
 */
export function containsSensitiveData(text) {
  if (!text || typeof text !== 'string') return false;
  return SENSITIVE_MEMORY_PATTERNS.some(pat => pat.test(text));
}

function scoreMemoryRelevance(mem, query = '', projectKey = '') {
  let score = 1;
  const qTokens = String(query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(t => t.length >= 3);

  const haystack = `${mem.title || ''} ${mem.content || ''} ${(mem.tags || []).join(' ')} ${mem.projectKey || ''}`.toLowerCase();
  for (const tok of qTokens) {
    if (haystack.includes(tok)) score += 2;
  }

  if (projectKey && mem.projectKey && mem.projectKey.toLowerCase() === String(projectKey).trim().toLowerCase()) {
    score += 5;
  }

  // Slight recency boost
  const ageDays = mem.updatedAt ? (Date.now() - new Date(mem.updatedAt).getTime()) / (1000 * 60 * 60 * 24) : 30;
  score += Math.max(0, 1 - ageDays / 60);
  return score;
}

/**
 * Retrieves active, non-expired saved memories ranked by relevance to the current query/project.
 * Returns [] immediately when memoryEnabled is false.
 */
export async function getActiveUserMemories({
  userId,
  organizationId,
  memoryEnabled = true,
  query = '',
  projectKey = '',
  limit = 10
}) {
  if (!memoryEnabled) return [];
  const now = new Date();
  const memories = await UserMemory.find({
    userId,
    organizationId,
    $or: [{ expiresAt: null }, { expiresAt: { $exists: false } }, { expiresAt: { $gt: now } }]
  })
    .sort({ updatedAt: -1 })
    .limit(30)
    .lean();

  const ranked = memories
    .map(m => ({ ...m, _relevanceScore: scoreMemoryRelevance(m, query, projectKey) }))
    .sort((a, b) => b._relevanceScore - a._relevanceScore)
    .slice(0, limit);

  const usedIds = ranked.map(m => m._id).filter(Boolean);
  if (usedIds.length > 0) {
    UserMemory.updateMany({ _id: { $in: usedIds }, userId, organizationId }, { lastUsedAt: now }).catch(() => {});
  }

  return ranked;
}

export async function listUserMemoriesForManagement({ userId, organizationId }) {
  const [user, memories] = await Promise.all([
    User.findOne({ _id: userId, organizationId }, 'memoryEnabled').lean(),
    UserMemory.find({ userId, organizationId }).sort({ updatedAt: -1 }).lean()
  ]);

  return {
    memoryEnabled: user?.memoryEnabled !== false,
    memories: memories.map(m => ({
      id: String(m._id),
      title: m.title,
      content: m.content,
      category: m.category,
      projectKey: m.projectKey || '',
      tags: m.tags || [],
      expiresAt: m.expiresAt || null,
      lastUsedAt: m.lastUsedAt || null,
      source: m.source,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt
    }))
  };
}

export async function setUserMemoryEnabled({ userId, organizationId, enabled }) {
  const user = await User.findOneAndUpdate(
    { _id: userId, organizationId },
    { memoryEnabled: Boolean(enabled) },
    { new: true, select: 'memoryEnabled' }
  );
  if (!user) {
    const err = new Error('User not found in organization.');
    err.statusCode = 404;
    throw err;
  }
  return { memoryEnabled: Boolean(user.memoryEnabled) };
}

export async function createUserMemory({
  userId,
  organizationId,
  title,
  content,
  category = 'preference',
  projectKey = '',
  tags = [],
  expiresAt = null,
  resolveConflict = true,
  source = 'user'
}) {
  const user = await User.findOne({ _id: userId, organizationId }, 'memoryEnabled').lean();
  if (user && user.memoryEnabled === false) {
    const err = new Error('Memory is currently disabled. Enable AI memory in Settings to save new memories.');
    err.statusCode = 400;
    throw err;
  }

  const cleanTitle = (title || '').trim();
  const cleanContent = (content || '').trim();
  const cleanProjectKey = String(projectKey || '').trim().slice(0, 80);
  const cleanTags = Array.isArray(tags)
    ? tags.map(t => String(t).trim().slice(0, 40)).filter(Boolean).slice(0, 10)
    : [];
  const parsedExpiry = expiresAt ? new Date(expiresAt) : null;
  const validExpiry = parsedExpiry && !Number.isNaN(parsedExpiry.getTime()) ? parsedExpiry : null;

  if (!cleanTitle || !cleanContent) {
    const err = new Error('Both memory title and content are required.');
    err.statusCode = 400;
    throw err;
  }

  if (containsSensitiveData(cleanTitle) || containsSensitiveData(cleanContent) || containsSensitiveData(cleanProjectKey)) {
    const err = new Error('Privacy Policy: Cannot store passwords, API keys, secrets, or sensitive personal/financial/medical information in AI memory.');
    err.statusCode = 400;
    throw err;
  }

  const safeCategory = ['preference', 'project', 'workflow', 'custom'].includes(category) ? category : 'custom';

  // Conflict resolution: if an active memory with the same title (case-insensitive) & projectKey exists, update/supersede it
  const escapedTitle = cleanTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existingConflict = await UserMemory.findOne({
    userId,
    organizationId,
    title: new RegExp(`^${escapedTitle}$`, 'i'),
    projectKey: cleanProjectKey
  });

  if (existingConflict) {
    if (!resolveConflict) {
      const err = new Error(`Memory conflict: An entry titled "${existingConflict.title}" already exists.`);
      err.statusCode = 409;
      throw err;
    }
    existingConflict.content = cleanContent;
    existingConflict.category = safeCategory;
    existingConflict.tags = cleanTags;
    existingConflict.expiresAt = validExpiry;
    existingConflict.source = source === 'agent' ? 'agent' : 'user';
    await existingConflict.save();
    return {
      id: String(existingConflict._id),
      title: existingConflict.title,
      content: existingConflict.content,
      category: existingConflict.category,
      projectKey: existingConflict.projectKey || '',
      tags: existingConflict.tags || [],
      expiresAt: existingConflict.expiresAt || null,
      conflictResolved: true,
      source: existingConflict.source,
      createdAt: existingConflict.createdAt,
      updatedAt: existingConflict.updatedAt
    };
  }

  const mem = await UserMemory.create({
    userId,
    organizationId,
    title: cleanTitle,
    content: cleanContent,
    category: safeCategory,
    projectKey: cleanProjectKey,
    tags: cleanTags,
    expiresAt: validExpiry,
    source: source === 'agent' ? 'agent' : 'user'
  });

  return {
    id: String(mem._id),
    title: mem.title,
    content: mem.content,
    category: mem.category,
    projectKey: mem.projectKey || '',
    tags: mem.tags || [],
    expiresAt: mem.expiresAt || null,
    conflictResolved: false,
    source: mem.source,
    createdAt: mem.createdAt,
    updatedAt: mem.updatedAt
  };
}

export async function updateUserMemory({ memoryId, userId, organizationId, title, content, category }) {
  const mem = await UserMemory.findOne({ _id: memoryId, userId, organizationId });
  if (!mem) {
    const err = new Error('Memory not found or access unauthorized.');
    err.statusCode = 404;
    throw err;
  }

  if (title !== undefined) {
    const cleanTitle = String(title).trim();
    if (!cleanTitle) throw Object.assign(new Error('Memory title cannot be empty.'), { statusCode: 400 });
    if (containsSensitiveData(cleanTitle)) {
      throw Object.assign(new Error('Privacy Policy: Sensitive data cannot be stored in memory.'), { statusCode: 400 });
    }
    mem.title = cleanTitle;
  }

  if (content !== undefined) {
    const cleanContent = String(content).trim();
    if (!cleanContent) throw Object.assign(new Error('Memory content cannot be empty.'), { statusCode: 400 });
    if (containsSensitiveData(cleanContent)) {
      throw Object.assign(new Error('Privacy Policy: Sensitive data cannot be stored in memory.'), { statusCode: 400 });
    }
    mem.content = cleanContent;
  }

  if (category && ['preference', 'project', 'workflow', 'custom'].includes(category)) {
    mem.category = category;
  }

  await mem.save();
  return {
    id: String(mem._id),
    title: mem.title,
    content: mem.content,
    category: mem.category,
    source: mem.source,
    createdAt: mem.createdAt,
    updatedAt: mem.updatedAt
  };
}

export async function deleteUserMemory({ memoryId, userId, organizationId }) {
  const deleted = await UserMemory.findOneAndDelete({ _id: memoryId, userId, organizationId });
  if (!deleted) {
    const err = new Error('Memory not found or access unauthorized.');
    err.statusCode = 404;
    throw err;
  }
  return { deletedId: String(deleted._id) };
}

export async function clearAllUserMemories({ userId, organizationId }) {
  const res = await UserMemory.deleteMany({ userId, organizationId });
  return { deletedCount: res.deletedCount || 0 };
}

/**
 * Loads or initializes a tenant- and user-scoped conversation with its attached documents.
 */
export async function loadConversationContext({ conversationId, userId, organizationId, explicitDocIds = [] }) {
  let conversation = null;

  if (conversationId) {
    conversation = await Conversation.findOne({
      _id: conversationId,
      organizationId,
      userId
    });
  }

  // Merge explicit document IDs with previously attached conversation documents
  const attachedIds = new Set(
    (conversation?.attachedDocumentIds || []).map(id => String(id))
  );
  for (const id of explicitDocIds) {
    if (id && id !== 'all') attachedIds.add(String(id));
  }

  const recentMessages = conversation?.messages?.slice(-MAX_RECENT_TURNS) || [];

  return {
    conversation,
    attachedDocIds: Array.from(attachedIds),
    conversationSummary: conversation?.summary || '',
    recentMessages
  };
}

/**
 * Resolves accessible documents for the current user within their organization.
 * Enforces RBAC clearance levels:
 * - employee: Public, Internal
 * - manager: Public, Internal, Confidential
 * - admin: All
 */
export async function getAuthorizedDocumentsForUser(user, targetDocIds = []) {
  const userOrgId = user.organizationId?._id || user.organizationId;
  const userRole = (user.role || '').toLowerCase();

  const query = { organizationId: userOrgId };
  if (userRole === 'employee') {
    query.accessLevel = { $in: ['Public', 'Internal'] };
  } else if (userRole === 'manager') {
    query.accessLevel = { $in: ['Public', 'Internal', 'Confidential'] };
  }

  if (Array.isArray(targetDocIds) && targetDocIds.length > 0) {
    query._id = targetDocIds.length === 1 ? targetDocIds[0] : { $in: targetDocIds };
  }

  return Document.find(query, '_id title originalFileName fileType accessLevel status chunksCount summary excerpt createdAt').sort({ createdAt: -1 });
}

/**
 * Persists a user+assistant turn, updates attachedDocumentIds, and summarizes long conversations.
 */
export async function saveConversationTurn({
  conversation,
  organizationId,
  userId,
  userMessage,
  assistantMessage,
  citations = [],
  webSources = [],
  deliverables = [],
  toolSteps = [],
  taskPlan = null,
  contextUsed = null,
  model = '',
  isDenied = false,
  attachedDocIds = []
}) {
  let conv = conversation;
  if (!conv) {
    conv = new Conversation({
      organizationId,
      userId,
      title: userMessage.length > 50 ? userMessage.substring(0, 50) + '...' : userMessage,
      attachedDocumentIds: [],
      messages: []
    });
  }

  // Update attached docs safely
  const mergedDocs = new Set((conv.attachedDocumentIds || []).map(id => String(id)));
  for (const id of attachedDocIds) {
    if (id) mergedDocs.add(String(id));
  }
  conv.attachedDocumentIds = Array.from(mergedDocs);

  conv.messages.push({
    sender: 'user',
    text: userMessage,
    citations: [],
    createdAt: new Date()
  });

  conv.messages.push({
    sender: 'assistant',
    text: assistantMessage,
    citations,
    webSources,
    deliverables,
    toolSteps,
    taskPlan,
    contextUsed,
    model,
    isDenied,
    createdAt: new Date()
  });

  // Summarize older turns if conversation grows long
  if (conv.messages.length >= SUMMARIZE_THRESHOLD && conv.messages.length % 6 === 0) {
    try {
      conv.summary = await summarizeConversationHistory(conv.messages.slice(0, -4), conv.summary);
    } catch {
      // Non-fatal
    }
  }

  await conv.save();
  const lastMsg = conv.messages[conv.messages.length - 1];
  return {
    conversationId: conv._id,
    messageId: lastMsg?._id || null,
    attachedDocumentIds: conv.attachedDocumentIds
  };
}

async function summarizeConversationHistory(olderMessages, previousSummary = '') {
  const transcript = olderMessages
    .slice(-12)
    .map(m => `${m.sender === 'user' ? 'User' : 'Assistant'}: ${(m.text || '').substring(0, 300)}`)
    .join('\n');

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey !== 'mock_key' && !apiKey.startsWith('demo')) {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `Summarize this conversation state concisely (key topics, referenced documents, and user goals) in 3-5 bullet points.
Previous Summary: ${previousSummary || 'None'}
Recent Messages:
${transcript}`;

    const res = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      config: { temperature: 0.1, maxOutputTokens: 300, thinkingConfig: { thinkingBudget: 0 } }
    });
    const text = res?.text?.trim();
    if (text) return text;
  }

  return `${previousSummary ? previousSummary + ' | ' : ''}Topics discussed: ${olderMessages
    .filter(m => m.sender === 'user')
    .slice(-3)
    .map(m => m.text.substring(0, 60))
    .join('; ')}`;
}
