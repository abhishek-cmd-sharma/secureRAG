import fs from 'fs';
import path from 'path';
import { Document } from '../models/Document.js';
import { UPLOADS_BUCKET, downloadGridFSToTempFile, safeUnlinkTemp } from '../services/gridfs.service.js';
import { generateEmbedding } from '../services/embedding.service.js';
import { searchVectorIndex, getDocumentChunks } from '../services/vectorStore.service.js';
import {
  generateSummaryWithGemini,
  generateComparisonWithGemini,
  generateExtractionWithGemini
} from '../services/gemini.service.js';
import {
  generateExamNotesService,
  generateQuestionsService,
  generateReportService
} from '../services/agentTools.service.js';
import { analyzeTabularFile } from '../services/dataAnalysis.service.js';
import { performWebSearch } from '../services/webSearch.service.js';
import { runDeepResearch } from '../services/deepResearch.service.js';
import { createDeliverableFile } from '../services/deliverable.service.js';
import { wrapUntrustedDocumentContent, wrapUntrustedWebContent } from './agentPrompt.js';
import { createAuditLog } from '../utils/auditService.js';

/**
 * Verifies tenant ownership and RBAC clearance for a document.
 */
export async function verifyDocumentAccess(docId, ctx, actionName = 'AGENT_DOC_ACCESS_DENIED') {
  const userOrgId = ctx.organizationId;
  const userRole = (ctx.userRole || '').toLowerCase();

  const doc = await Document.findOne({ _id: docId, organizationId: userOrgId });
  if (!doc) {
    await createAuditLog({
      req: ctx.req,
      organizationId: userOrgId,
      actorId: ctx.userId,
      action: actionName,
      resourceType: 'DOCUMENT',
      resourceId: String(docId),
      result: 'denied',
      details: 'Document not found in caller organization or cross-tenant access blocked.'
    });
    return { authorized: false, error: `Document (${docId}) not found in your organization.` };
  }

  if (userRole === 'employee' && ['Confidential', 'Restricted'].includes(doc.accessLevel)) {
    await createAuditLog({
      req: ctx.req,
      organizationId: userOrgId,
      actorId: ctx.userId,
      action: actionName,
      resourceType: 'DOCUMENT',
      resourceId: String(doc._id),
      resourceName: doc.title,
      result: 'denied',
      details: `Employee attempted to access ${doc.accessLevel} document via agent tool.`
    });
    return {
      authorized: false,
      error: `Access Denied: Your role ('employee') does not have clearance for '${doc.accessLevel}' document "${doc.title}".`
    };
  }

  if (userRole === 'manager' && doc.accessLevel === 'Restricted') {
    await createAuditLog({
      req: ctx.req,
      organizationId: userOrgId,
      actorId: ctx.userId,
      action: actionName,
      resourceType: 'DOCUMENT',
      resourceId: String(doc._id),
      resourceName: doc.title,
      result: 'denied',
      details: 'Manager attempted to access Restricted document via agent tool.'
    });
    return {
      authorized: false,
      error: `Access Denied: 'Restricted' document "${doc.title}" is reserved for Administrators.`
    };
  }

  return { authorized: true, doc };
}

/**
 * Resolves a document reference (explicit ID or filename/title) within the user's authorized documents.
 */
async function resolveDocumentId(docRef, ctx) {
  if (!docRef && ctx.activeDocIds?.length > 0) {
    return ctx.activeDocIds[0];
  }
  if (!docRef) return null;

  // Check if valid 24-char ObjectId
  if (/^[a-f\d]{24}$/i.test(String(docRef).trim())) {
    return String(docRef).trim();
  }

  // Match by title or originalFileName inside caller's org
  const escaped = String(docRef).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = await Document.findOne({
    organizationId: ctx.organizationId,
    $or: [
      { title: new RegExp(escaped, 'i') },
      { originalFileName: new RegExp(escaped, 'i') }
    ]
  }, '_id');

  return match ? String(match._id) : null;
}

/**
 * Tool definitions compatible with Gemini Function Calling.
 */
export const TOOL_DEFINITIONS = {
  read_uploaded_file: {
    label: 'Reading uploaded file',
    declaration: {
      name: 'read_uploaded_file',
      description: 'Read the extracted content and metadata of a specific uploaded or authorized file.',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentId: { type: 'STRING', description: 'Document ID or filename/title to read. Optional if a file is already attached in conversation.' },
          maxChunks: { type: 'NUMBER', description: 'Maximum number of chunks to return (default 12).' }
        }
      }
    },
    async execute(args, ctx) {
      const targetId = await resolveDocumentId(args.documentId, ctx);
      if (!targetId) return { success: false, error: 'No target document specified or found.' };

      const access = await verifyDocumentAccess(targetId, ctx);
      if (!access.authorized) return { success: false, error: access.error };

      const chunks = await getDocumentChunks(targetId, String(ctx.organizationId));
      const limit = Math.min(Math.max(1, Number(args.maxChunks) || 12), 25);
      const selected = chunks.slice(0, limit);

      const content = selected.length > 0
        ? selected.map(c => wrapUntrustedDocumentContent(access.doc.title, c.text, { page: c.page, accessLevel: access.doc.accessLevel })).join('\n\n')
        : wrapUntrustedDocumentContent(access.doc.title, `${access.doc.summary}\n${access.doc.excerpt}`, { page: 1, accessLevel: access.doc.accessLevel });

      return {
        success: true,
        data: {
          documentId: String(access.doc._id),
          title: access.doc.title,
          fileType: access.doc.fileType,
          accessLevel: access.doc.accessLevel,
          unitCount: access.doc.unitCount || chunks.length,
          unitLabel: access.doc.unitLabel || 'pages',
          headings: access.doc.headings || [],
          tableCount: access.doc.tableCount || 0,
          structuredProfile: access.doc.structuredProfile || null,
          totalChunks: chunks.length,
          content
        },
        citations: selected.map(c => ({
          documentId: access.doc._id,
          docName: access.doc.title,
          page: c.page || 1,
          slide: c.slide || null,
          sheet: c.sheet || null,
          section: c.section || null,
          chunkId: c.chunkId || `p${c.page || 1}`,
          excerpt: (c.text || '').substring(0, 250),
          snippet: c.text,
          matchScore: 'Direct Read'
        }))
      };
    }
  },

  search_file: {
    label: 'Searching relevant sections in file',
    declaration: {
      name: 'search_file',
      description: 'Semantically search within a specific document for passages relevant to a query.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: { type: 'STRING', description: 'Search query.' },
          documentId: { type: 'STRING', description: 'Target document ID or title.' },
          topK: { type: 'NUMBER', description: 'Number of passages to retrieve (default 6).' }
        },
        required: ['query']
      }
    },
    async execute(args, ctx) {
      const query = (args.query || '').trim();
      if (!query) return { success: false, error: 'query is required.' };

      const targetId = await resolveDocumentId(args.documentId, ctx);
      if (!targetId) return { success: false, error: 'Target document not specified or not found.' };

      const access = await verifyDocumentAccess(targetId, ctx);
      if (!access.authorized) return { success: false, error: access.error };

      const emb = await generateEmbedding(query);
      const threshold = process.env.NODE_ENV === 'test' ? -0.5 : parseFloat(process.env.RAG_SIMILARITY_THRESHOLD || '0.20');
      const limit = Math.min(Math.max(1, Number(args.topK) || 6), 12);

      const matches = await searchVectorIndex(
        emb.embedding,
        { organizationId: String(ctx.organizationId), documentId: targetId },
        limit,
        threshold
      );

      const passages = matches.map(m => wrapUntrustedDocumentContent(
        access.doc.title,
        m.payload?.text || '',
        { page: m.payload?.page || 1, accessLevel: access.doc.accessLevel }
      ));

      return {
        success: true,
        data: {
          documentId: targetId,
          title: access.doc.title,
          matchCount: matches.length,
          passages
        },
        citations: matches.map(m => ({
          documentId: access.doc._id,
          docName: access.doc.title,
          page: m.payload?.page || 1,
          chunkId: m.payload?.chunkId || `p${m.payload?.page || 1}`,
          excerpt: (m.payload?.text || '').substring(0, 250),
          snippet: m.payload?.text || '',
          matchScore: `${Math.round((m.score || 0.8) * 100)}% Cosine Match`
        }))
      };
    }
  },

  search_all_documents: {
    label: 'Searching authorized knowledge base',
    declaration: {
      name: 'search_all_documents',
      description: 'Search across all knowledge-base documents authorized for the current user in their organization.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: { type: 'STRING', description: 'Semantic search query.' },
          topK: { type: 'NUMBER', description: 'Maximum passages to return (default 6).' }
        },
        required: ['query']
      }
    },
    async execute(args, ctx) {
      const query = (args.query || '').trim();
      if (!query) return { success: false, error: 'query is required.' };

      const userRole = (ctx.userRole || '').toLowerCase();
      const docQuery = { organizationId: ctx.organizationId };
      if (userRole === 'employee') docQuery.accessLevel = { $in: ['Public', 'Internal'] };
      else if (userRole === 'manager') docQuery.accessLevel = { $in: ['Public', 'Internal', 'Confidential'] };

      const authorizedDocs = await Document.find(docQuery, '_id title originalFileName accessLevel');
      if (authorizedDocs.length === 0) {
        return { success: true, data: { matchCount: 0, passages: [], note: 'No authorized documents available.' }, citations: [] };
      }

      const docMap = new Map(authorizedDocs.map(d => [String(d._id), d]));
      const emb = await generateEmbedding(query);
      const threshold = process.env.NODE_ENV === 'test' ? -0.5 : parseFloat(process.env.RAG_SIMILARITY_THRESHOLD || '0.20');
      const limit = Math.min(Math.max(1, Number(args.topK) || 6), 12);

      const matches = await searchVectorIndex(
        emb.embedding,
        { organizationId: String(ctx.organizationId), documentIds: Array.from(docMap.keys()) },
        limit,
        threshold
      );

      const validMatches = matches.filter(m => docMap.has(String(m.payload?.documentId)));
      const passages = validMatches.map(m => {
        const doc = docMap.get(String(m.payload.documentId));
        return wrapUntrustedDocumentContent(doc.title, m.payload?.text || '', {
          page: m.payload?.page || 1,
          accessLevel: doc.accessLevel
        });
      });

      return {
        success: true,
        data: { matchCount: validMatches.length, passages },
        citations: validMatches.map(m => {
          const doc = docMap.get(String(m.payload.documentId));
          return {
            documentId: doc._id,
            docName: doc.title,
            page: m.payload?.page || 1,
            chunkId: m.payload?.chunkId || `p${m.payload?.page || 1}`,
            excerpt: (m.payload?.text || '').substring(0, 250),
            snippet: m.payload?.text || '',
            matchScore: `${Math.round((m.score || 0.8) * 100)}% Cosine Match`
          };
        })
      };
    }
  },

  answer_from_file: {
    label: 'Searching file for answer',
    declaration: {
      name: 'answer_from_file',
      description: 'Retrieve relevant passages from a specific file to answer a user question with page/section citations.',
      parameters: {
        type: 'OBJECT',
        properties: {
          question: { type: 'STRING', description: 'The question to answer from the file.' },
          documentId: { type: 'STRING', description: 'Target document ID or title.' }
        },
        required: ['question']
      }
    },
    async execute(args, ctx) {
      return TOOL_DEFINITIONS.search_file.execute(
        { query: args.question, documentId: args.documentId, topK: 8 },
        ctx
      );
    }
  },

  summarize_file: {
    label: 'Summarizing document',
    declaration: {
      name: 'summarize_file',
      description: 'Generate a short, detailed, or structured summary of an authorized file.',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentId: { type: 'STRING', description: 'Target document ID or title.' },
          summaryType: {
            type: 'STRING',
            description: 'One of: short, detailed, key_points, objectives_solutions, technologies, pros_cons.'
          }
        }
      }
    },
    async execute(args, ctx) {
      const targetId = await resolveDocumentId(args.documentId, ctx);
      if (!targetId) return { success: false, error: 'Target document not specified or not found.' };

      const access = await verifyDocumentAccess(targetId, ctx);
      if (!access.authorized) return { success: false, error: access.error };

      const rawChunks = await getDocumentChunks(targetId, String(ctx.organizationId));
      if (!rawChunks || rawChunks.length === 0) {
        return { success: false, error: `No indexed content found for "${access.doc.title}".` };
      }

      const contextChunks = rawChunks.map(c => ({
        text: c.text,
        page: c.page || 1,
        chunkId: c.chunkId || `p${c.page || 1}`,
        docName: access.doc.title,
        documentId: String(access.doc._id)
      }));

      const res = await generateSummaryWithGemini(contextChunks, args.summaryType || 'detailed');
      return {
        success: true,
        data: { title: access.doc.title, summaryType: args.summaryType || 'detailed', summary: res.summary },
        citations: (res.citations || []).slice(0, 8).map(c => ({
          documentId: access.doc._id,
          docName: access.doc.title,
          page: c.page || 1,
          chunkId: c.chunkId || `p${c.page || 1}`,
          excerpt: (c.snippet || '').substring(0, 250),
          snippet: c.snippet || '',
          matchScore: 'Summary Source'
        }))
      };
    }
  },

  compare_files: {
    label: 'Comparing documents',
    declaration: {
      name: 'compare_files',
      description: 'Compare two or more authorized documents for similarities, differences, contradictions, and missing details.',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentIds: {
            type: 'ARRAY',
            items: { type: 'STRING' },
            description: 'List of 2 or more document IDs or titles to compare.'
          }
        },
        required: ['documentIds']
      }
    },
    async execute(args, ctx) {
      const rawIds = Array.isArray(args.documentIds) && args.documentIds.length >= 2
        ? args.documentIds
        : (ctx.activeDocIds || []);

      if (rawIds.length < 2) {
        return { success: false, error: 'At least two documents are required to compare.' };
      }

      const docGroups = [];
      for (const ref of rawIds.slice(0, 4)) {
        const resolvedId = await resolveDocumentId(ref, ctx);
        if (!resolvedId) return { success: false, error: `Document "${ref}" not found.` };

        const access = await verifyDocumentAccess(resolvedId, ctx);
        if (!access.authorized) return { success: false, error: access.error };

        const chunks = await getDocumentChunks(resolvedId, String(ctx.organizationId));
        docGroups.push({
          documentId: String(access.doc._id),
          docName: access.doc.title,
          chunks: chunks.map(c => ({
            text: c.text,
            page: c.page || 1,
            chunkId: c.chunkId || `p${c.page || 1}`,
            docName: access.doc.title,
            documentId: String(access.doc._id)
          }))
        });
      }

      const res = await generateComparisonWithGemini(docGroups);
      return {
        success: true,
        data: { comparison: res.comparison, documents: docGroups.map(d => d.docName) },
        citations: (res.citations || []).slice(0, 8).map(c => ({
          docName: c.docName,
          page: c.page || 1,
          excerpt: (c.snippet || '').substring(0, 250),
          snippet: c.snippet || '',
          matchScore: 'Comparison Source'
        }))
      };
    }
  },

  extract_information: {
    label: 'Extracting structured information',
    declaration: {
      name: 'extract_information',
      description: 'Extract structured fields (dates, names, requirements, objectives, deadlines, risks, technologies, definitions, or custom fields) from a document.',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentId: { type: 'STRING', description: 'Target document ID or title.' },
          extractionType: {
            type: 'STRING',
            description: 'One of: technologies, objectives, deadlines_dates, requirements, risks_mitigations, all.'
          }
        }
      }
    },
    async execute(args, ctx) {
      const targetId = await resolveDocumentId(args.documentId, ctx);
      if (!targetId) return { success: false, error: 'Target document not specified or not found.' };

      const access = await verifyDocumentAccess(targetId, ctx);
      if (!access.authorized) return { success: false, error: access.error };

      const rawChunks = await getDocumentChunks(targetId, String(ctx.organizationId));
      if (!rawChunks || rawChunks.length === 0) {
        return { success: false, error: `No indexed content found for "${access.doc.title}".` };
      }

      const contextChunks = rawChunks.map(c => ({
        text: c.text,
        page: c.page || 1,
        chunkId: c.chunkId || `p${c.page || 1}`,
        docName: access.doc.title,
        documentId: String(access.doc._id)
      }));

      const res = await generateExtractionWithGemini(contextChunks, args.extractionType || 'all');
      return {
        success: true,
        data: { title: access.doc.title, extractionType: args.extractionType || 'all', structured: res.data, markdown: res.markdown },
        citations: (res.citations || []).slice(0, 6).map(c => ({
          documentId: access.doc._id,
          docName: access.doc.title,
          page: c.page || 1,
          excerpt: (c.snippet || '').substring(0, 250),
          snippet: c.snippet || '',
          matchScore: 'Extracted Source'
        }))
      };
    }
  },

  generate_exam_notes: {
    label: 'Creating exam & study notes',
    declaration: {
      name: 'generate_exam_notes',
      description: 'Create structured, source-grounded exam or study notes (short, detailed, exam_oriented, beginner_friendly) from an uploaded document.',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentId: { type: 'STRING', description: 'Target document ID or title.' },
          style: { type: 'STRING', description: 'One of: short, detailed, exam_oriented, beginner_friendly.' },
          topic: { type: 'STRING', description: 'Optional specific topic or chapter focus.' }
        }
      }
    },
    async execute(args, ctx) {
      const targetId = await resolveDocumentId(args.documentId, ctx);
      if (!targetId) return { success: false, error: 'Target document not specified or not found.' };

      const access = await verifyDocumentAccess(targetId, ctx);
      if (!access.authorized) return { success: false, error: access.error };

      const rawChunks = await getDocumentChunks(targetId, String(ctx.organizationId));
      const chunks = rawChunks.length > 0
        ? rawChunks.map(c => ({ ...c, docName: access.doc.title }))
        : [{ page: 1, text: `${access.doc.summary}\n${access.doc.excerpt}`, docName: access.doc.title }];

      const res = await generateExamNotesService({
        docName: access.doc.title,
        chunks,
        style: args.style || 'exam_oriented',
        topic: args.topic || ''
      });

      return {
        success: true,
        data: { title: access.doc.title, style: args.style || 'exam_oriented', notes: res.notes },
        citations: chunks.slice(0, 6).map(c => ({
          documentId: access.doc._id,
          docName: access.doc.title,
          page: c.page || 1,
          chunkId: c.chunkId || `p${c.page || 1}`,
          excerpt: (c.text || '').substring(0, 250),
          snippet: c.text || '',
          matchScore: 'Notes Source'
        }))
      };
    }
  },

  generate_questions: {
    label: 'Generating practice questions & MCQs',
    declaration: {
      name: 'generate_questions',
      description: 'Generate non-repeating MCQs, True/False, short-answer, long-answer, or viva questions with answers and explanations from a document.',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentId: { type: 'STRING', description: 'Target document ID or title.' },
          quantity: { type: 'NUMBER', description: 'Number of questions to generate (1-30, default 10).' },
          questionType: { type: 'STRING', description: 'One of: mcq, true_false, short_answer, long_answer, viva, practice_test.' },
          difficulty: { type: 'STRING', description: 'One of: easy, medium, hard, mixed.' },
          topic: { type: 'STRING', description: 'Optional topic or chapter focus.' }
        }
      }
    },
    async execute(args, ctx) {
      const targetId = await resolveDocumentId(args.documentId, ctx);
      if (!targetId) return { success: false, error: 'Target document not specified or not found.' };

      const access = await verifyDocumentAccess(targetId, ctx);
      if (!access.authorized) return { success: false, error: access.error };

      const rawChunks = await getDocumentChunks(targetId, String(ctx.organizationId));
      const chunks = rawChunks.length > 0
        ? rawChunks.map(c => ({ ...c, docName: access.doc.title }))
        : [{ page: 1, text: `${access.doc.summary}\n${access.doc.excerpt}`, docName: access.doc.title }];

      const res = await generateQuestionsService({
        docName: access.doc.title,
        chunks,
        questionType: args.questionType || 'mcq',
        quantity: args.quantity || 10,
        difficulty: args.difficulty || 'medium',
        topic: args.topic || ''
      });

      return {
        success: true,
        data: { title: access.doc.title, count: res.count, questionType: res.questionType, difficulty: res.difficulty, questions: res.questions },
        citations: chunks.slice(0, 6).map(c => ({
          documentId: access.doc._id,
          docName: access.doc.title,
          page: c.page || 1,
          chunkId: c.chunkId || `p${c.page || 1}`,
          excerpt: (c.text || '').substring(0, 250),
          snippet: c.text || '',
          matchScore: 'Quiz Source'
        }))
      };
    }
  },

  explain_content: {
    label: 'Analyzing content for explanation',
    declaration: {
      name: 'explain_content',
      description: 'Retrieve document content to explain it at a requested difficulty level (beginner, intermediate, advanced).',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentId: { type: 'STRING', description: 'Target document ID or title.' },
          topic: { type: 'STRING', description: 'Topic or section to explain.' },
          level: { type: 'STRING', description: 'beginner, intermediate, or advanced.' }
        }
      }
    },
    async execute(args, ctx) {
      if (args.topic) {
        return TOOL_DEFINITIONS.search_file.execute({ query: args.topic, documentId: args.documentId, topK: 6 }, ctx);
      }
      return TOOL_DEFINITIONS.read_uploaded_file.execute({ documentId: args.documentId, maxChunks: 10 }, ctx);
    }
  },

  analyze_data_file: {
    label: 'Analyzing spreadsheet / data file',
    declaration: {
      name: 'analyze_data_file',
      description: 'Deterministically analyze CSV or XLSX files (row/column counts, missing values, duplicates, min/max/avg/median/sum, outliers, top/bottom records, category comparisons, trends, correlations).',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentId: { type: 'STRING', description: 'Target CSV/XLSX document ID or title.' },
          sheetName: { type: 'STRING', description: 'Optional specific sheet name.' },
          topN: { type: 'NUMBER', description: 'Number of top/bottom records to include (default 5).' },
          focus: { type: 'STRING', description: 'Specific metric, column, or trend to highlight.' }
        }
      }
    },
    async execute(args, ctx) {
      const targetId = await resolveDocumentId(args.documentId, ctx);
      if (!targetId) return { success: false, error: 'Target data file not specified or not found.' };

      const access = await verifyDocumentAccess(targetId, ctx);
      if (!access.authorized) return { success: false, error: access.error };

      let tempPath = null;
      const localPath = access.doc.storagePath && fs.existsSync(access.doc.storagePath)
        ? access.doc.storagePath
        : access.doc.gridfsFileId
          ? (tempPath = await downloadGridFSToTempFile(
              access.doc.gridfsFileId,
              UPLOADS_BUCKET,
              path.extname(access.doc.originalFileName || access.doc.title || '')
            ))
          : null;

      if (localPath) {
        try {
          const analysis = analyzeTabularFile(localPath, access.doc.originalFileName || access.doc.title, {
            sheetName: args.sheetName,
            topN: args.topN || 5
          });
          return {
            success: true,
            data: {
              title: access.doc.title,
              sheetCount: analysis.sheetCount,
              sheets: analysis.sheets,
              markdown: analysis.markdown
            },
            citations: [{
              documentId: access.doc._id,
              docName: access.doc.title,
              page: 1,
              excerpt: analysis.markdown.substring(0, 250),
              snippet: analysis.markdown.substring(0, 1200),
              matchScore: 'Deterministic Analysis'
            }]
          };
        } catch (err) {
          return { success: false, error: `Data analysis error: ${err.message}` };
        } finally {
          await safeUnlinkTemp(tempPath);
        }
      }

      return TOOL_DEFINITIONS.read_uploaded_file.execute({ documentId: targetId, maxChunks: 15 }, ctx);
    }
  },

  analyze_image: {
    label: 'Analyzing image content',
    declaration: {
      name: 'analyze_image',
      description: 'Read extracted OCR text, diagram descriptions, and table data from an uploaded PNG, JPG, or JPEG image.',
      parameters: {
        type: 'OBJECT',
        properties: {
          documentId: { type: 'STRING', description: 'Target image document ID or filename.' }
        }
      }
    },
    async execute(args, ctx) {
      return TOOL_DEFINITIONS.read_uploaded_file.execute({ documentId: args.documentId, maxChunks: 8 }, ctx);
    }
  },

  generate_report: {
    label: 'Preparing structured report',
    declaration: {
      name: 'generate_report',
      description: 'Use this tool whenever the user asks to generate, create, write, or prepare a structured report (academic, business, data_analysis, research_summary, document_analysis) from one or more authorized files.',
      parameters: {
        type: 'OBJECT',
        properties: {
          topic: { type: 'STRING', description: 'Optional report topic or focus.' },
          documentId: { type: 'STRING', description: 'Optional single document ID or title.' },
          documentIds: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Optional list of document IDs or titles.' },
          reportType: { type: 'STRING', description: 'One of: academic, business, data_analysis, research_summary, document_analysis.' }
        }
      }
    },
    async execute(args, ctx) {
      const refs = Array.isArray(args.documentIds) && args.documentIds.length > 0
        ? args.documentIds
        : args.documentId
          ? [args.documentId]
          : (ctx.activeDocIds || []);

      const docGroups = [];
      for (const ref of refs.slice(0, 4)) {
        const resolvedId = await resolveDocumentId(ref, ctx);
        if (!resolvedId) continue;
        const access = await verifyDocumentAccess(resolvedId, ctx);
        if (!access.authorized) return { success: false, error: access.error };

        const rawChunks = await getDocumentChunks(resolvedId, String(ctx.organizationId));
        const chunks = rawChunks.length > 0
          ? rawChunks
          : [{ page: 1, text: `${access.doc.summary}\n${access.doc.excerpt}` }];
        docGroups.push({
          documentId: String(access.doc._id),
          docName: access.doc.title,
          chunks
        });
      }

      if (docGroups.length === 0) {
        const searchRes = await TOOL_DEFINITIONS.search_all_documents.execute({ query: args.topic || 'overview', topK: 8 }, ctx);
        if (!searchRes.success || !searchRes.citations?.length) {
          return { success: false, error: 'No authorized source documents found to build the report.' };
        }
        const byDoc = new Map();
        for (const c of searchRes.citations) {
          const k = String(c.documentId || c.docName);
          if (!byDoc.has(k)) byDoc.set(k, { documentId: k, docName: c.docName, chunks: [] });
          byDoc.get(k).chunks.push({ page: c.page, text: c.snippet || c.excerpt });
        }
        docGroups.push(...byDoc.values());
      }

      const res = await generateReportService({
        docGroups,
        reportType: args.reportType || 'document_analysis',
        topic: args.topic || ''
      });

      return {
        success: true,
        data: { reportType: res.reportType, documents: docGroups.map(d => d.docName), report: res.report },
        citations: docGroups.flatMap(g => g.chunks.slice(0, 3).map(c => ({
          documentId: g.documentId,
          docName: g.docName,
          page: c.page || 1,
          excerpt: (c.text || '').substring(0, 250),
          snippet: c.text || '',
          matchScore: 'Report Source'
        })))
      };
    }
  },

  web_search: {
    label: 'Searching live web sources',
    declaration: {
      name: 'web_search',
      description: 'Search the live web for current events, recent versions, official online documentation, external facts, or up-to-date statistics. Returns grounded summary and verifiable source URLs.',
      parameters: {
        type: 'OBJECT',
        properties: {
          query: { type: 'STRING', description: 'Focused web search query.' }
        },
        required: ['query']
      }
    },
    async execute(args, ctx) {
      if (ctx.disableWebSearch) {
        return { success: false, error: 'Web search is disabled for this request per user instruction.' };
      }
      ctx.webSearchCount = (ctx.webSearchCount || 0) + 1;
      if (ctx.webSearchCount > 3) {
        return { success: false, error: 'Maximum web search limit (3 per request) reached.' };
      }

      const res = await performWebSearch(args.query);
      if (!res.success) {
        return { success: false, error: res.error };
      }

      return {
        success: true,
        data: {
          query: res.query,
          summary: wrapUntrustedWebContent(res.query, res.summary),
          sourceCount: res.sources.length,
          sources: res.sources.map(s => ({
            title: s.title,
            url: s.url,
            domain: s.domain,
            sourceType: s.sourceType,
            publishedDate: s.publishedDate,
            snippet: s.snippet
          }))
        },
        webSources: res.sources
      };
    }
  },

  deep_research: {
    label: 'Running deep cross-source research',
    declaration: {
      name: 'deep_research',
      description: 'Perform multi-query deep research combining authorized documents and live web search with contradiction detection and source reliability assessment.',
      parameters: {
        type: 'OBJECT',
        properties: {
          topic: { type: 'STRING', description: 'Complex research topic or claim to verify across sources.' },
          maxSubQueries: { type: 'NUMBER', description: 'Maximum sub-queries to execute (1-3, default 2).' }
        },
        required: ['topic']
      }
    },
    async execute(args, ctx) {
      const topic = String(args.topic || '').trim();
      if (!topic) return { success: false, error: 'Research topic is required.' };

      // Gather authorized document passages first (strictly tenant + RBAC scoped)
      let docPassages = [];
      let citations = [];
      try {
        const docRes = await TOOL_DEFINITIONS.search_all_documents.execute({ query: topic }, ctx);
        if (docRes?.success) {
          docPassages = docRes.data?.passages || [];
          citations = docRes.citations || [];
        }
      } catch {
        // Proceed with web research if doc search fails
      }

      const res = await runDeepResearch({
        topic,
        docPassages,
        disableWebSearch: Boolean(ctx.disableWebSearch),
        maxSubQueries: Math.min(Math.max(1, Number(args.maxSubQueries) || 2), 3)
      });

      if (!res.success) {
        return { success: false, error: res.error };
      }

      return {
        success: true,
        data: {
          topic: res.topic,
          subQueries: res.subQueries,
          contradictions: res.contradictions,
          reliabilityCounts: res.reliabilityCounts,
          report: res.report
        },
        citations,
        webSources: res.webSources
      };
    }
  },

  generate_deliverable: {
    label: 'Generating downloadable deliverable',
    declaration: {
      name: 'generate_deliverable',
      description: 'Generate a downloadable PDF, DOCX, XLSX, or CSV deliverable file from document analysis, research, notes, or structured data.',
      parameters: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING', description: 'Title for the deliverable file.' },
          format: { type: 'STRING', description: 'File format: pdf, docx, xlsx, or csv.' },
          content: { type: 'STRING', description: 'Body text or Markdown content to include in the deliverable.' },
          documentIds: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Optional authorized document IDs to ground the deliverable if content is omitted.' }
        },
        required: ['title', 'format']
      }
    },
    async execute(args, ctx) {
      const fmt = String(args.format || 'pdf').toLowerCase();
      if (!['pdf', 'docx', 'xlsx', 'csv'].includes(fmt)) {
        return { success: false, error: `Unsupported format "${fmt}". Use pdf, docx, xlsx, or csv.` };
      }

      let bodyContent = String(args.content || '').trim();
      const citations = [];

      if (!bodyContent) {
        const targetIds = Array.isArray(args.documentIds) && args.documentIds.length > 0
          ? args.documentIds
          : (ctx.activeDocIds || []);
        const snippets = [];
        for (const id of targetIds.slice(0, 3)) {
          const access = await verifyDocumentAccess(id, ctx);
          if (!access.authorized) {
            return { success: false, error: access.error };
          }
          const chunks = await getDocumentChunks(id, String(ctx.organizationId));
          const text = chunks.slice(0, 6).map(c => c.text).join('\n\n') || access.doc.summary || access.doc.excerpt || '';
          snippets.push(`## ${access.doc.title}\n${text}`);
          if (chunks[0]) {
            citations.push({
              documentId: access.doc._id,
              docName: access.doc.title,
              page: chunks[0].page || 1,
              excerpt: chunks[0].text.slice(0, 220),
              matchScore: 'Deliverable Source'
            });
          }
        }
        bodyContent = snippets.join('\n\n') || `Deliverable: ${args.title || 'Report'}`;
      }

      const deliverable = await createDeliverableFile({
        userId: ctx.userId,
        organizationId: ctx.organizationId,
        conversationId: ctx.conversationId || null,
        title: args.title || 'ASTRIX Deliverable',
        format: fmt,
        content: bodyContent
      });

      return {
        success: true,
        data: {
          deliverable,
          markdown: `Generated downloadable **${fmt.toUpperCase()}** deliverable: **${deliverable.fileName}** (${deliverable.sizeBytes} bytes).`
        },
        citations,
        deliverables: [deliverable]
      };
    }
  }
};

export function getGeminiFunctionDeclarations() {
  return Object.values(TOOL_DEFINITIONS).map(t => t.declaration);
}

export async function executeRegisteredTool(toolName, args, ctx) {
  const tool = TOOL_DEFINITIONS[toolName];
  if (!tool) {
    return { success: false, error: `Unknown tool: ${toolName}` };
  }
  if (args !== null && typeof args !== 'object') {
    return { success: false, error: `Invalid arguments for tool: ${toolName}` };
  }
  return tool.execute(args || {}, ctx);
}
