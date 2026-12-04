import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import * as XLSX from 'xlsx';
import { analyzeSheetRows, analyzeTabularFile } from '../src/services/dataAnalysis.service.js';
import {
  generateExamNotesService,
  generateQuestionsService,
  generateReportService
} from '../src/services/agentTools.service.js';
import { classifyIntent, INTENTS } from '../src/agent/intentClassifier.js';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'securerag-p5-'));
test.after(() => {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
});

test('Phase 5: Deterministic data analysis computes stats, missing, duplicates, outliers, categories, trends & correlations', () => {
  const rows = [
    ['Month', 'Category', 'Sales', 'Units'],
    ['Jan', 'Cloud', 100, 10],
    ['Feb', 'Cloud', 110, 11],
    ['Mar', 'Security', 120, 12],
    ['Mar', 'Security', 120, 12], // duplicate row
    ['Apr', 'Cloud', 130, 13],
    ['May', 'Cloud', '', 14],      // missing Sales
    ['Jun', 'Security', 140, 14],
    ['Jul', 'Security', 900, 90]   // clear IQR outlier + upward trend
  ];

  const analysis = analyzeSheetRows('Q1_Q2', rows, { topN: 3 });
  assert.equal(analysis.empty, false);
  assert.equal(analysis.rowCount, 8);
  assert.equal(analysis.columnCount, 4);
  assert.equal(analysis.duplicateCount, 1);
  assert.equal(analysis.totalMissing, 1);
  assert.equal(analysis.columns.Sales.min, 100);
  assert.equal(analysis.columns.Sales.max, 900);
  assert.equal(analysis.columns.Sales.sum, 1620);
  assert.equal(analysis.columns.Sales.median, 120);
  assert.ok(analysis.columns.Sales.outlierCount >= 1);
  assert.equal(analysis.columns.Sales.trend, 'increasing');
  assert.equal(analysis.topRecords.length, 3);
  assert.equal(analysis.topRecords[0].Sales, 900);
  assert.ok(analysis.categoryComparison.length === 2);
  assert.ok(analysis.correlations.some(c => c.pair === 'Sales vs Units' && c.r === 1));
});

test('Phase 5: analyzeTabularFile handles multi-sheet XLSX, empty sheets, and large datasets safely', () => {
  const wb = XLSX.utils.book_new();
  const s1 = XLSX.utils.aoa_to_sheet([['Product', 'Revenue'], ['Alpha', 500], ['Beta', 1200]]);
  const s2 = XLSX.utils.aoa_to_sheet([['EmptyCol']]);
  XLSX.utils.book_append_sheet(wb, s1, 'Sales');
  XLSX.utils.book_append_sheet(wb, s2, 'EmptySheet');

  const xlsxPath = path.join(tmpDir, 'report.xlsx');
  XLSX.writeFile(wb, xlsxPath);

  const res = analyzeTabularFile(xlsxPath, 'report.xlsx');
  assert.equal(res.sheetCount, 2);
  assert.equal(res.sheets[0].empty, false);
  assert.equal(res.sheets[1].empty, true);
  assert.match(res.markdown, /Data Analysis Report: report\.xlsx/);

  // Large dataset cap (> 50,000 rows)
  const bigRows = [['Id', 'Value']];
  for (let i = 1; i <= 50050; i++) bigRows.push([i, i * 2]);
  const bigRes = analyzeSheetRows('Big', bigRows);
  assert.equal(bigRes.truncatedToMaxRows, true);
  assert.equal(bigRes.rowCount, 50000);

  // Unsupported format rejection
  const txtPath = path.join(tmpDir, 'bad.txt');
  fs.writeFileSync(txtPath, 'hello');
  assert.throws(() => analyzeTabularFile(txtPath, 'bad.txt'), /Unsupported tabular format/);
});

test('Phase 5: Exam notes, question generation, and report services produce grounded outputs', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'mock_key';

  try {
    const chunks = [
      { page: 1, text: 'Zero Trust requires continuous verification of every user and device.', docName: 'Security.pdf' },
      { page: 2, text: 'AES-256-GCM encryption protects vector payloads at rest.', docName: 'Security.pdf' }
    ];

    const notes = await generateExamNotesService({ docName: 'Security.pdf', chunks, style: 'short', topic: 'Zero Trust' });
    assert.match(notes.notes, /Study Notes: Security\.pdf/);
    assert.match(notes.notes, /Page 1/);

    const quiz = await generateQuestionsService({ docName: 'Security.pdf', chunks, questionType: 'mcq', quantity: 2, difficulty: 'hard' });
    assert.equal(quiz.count, 2);
    assert.match(quiz.questions, /Q1 \(hard, mcq\)/);

    const report = await generateReportService({
      docGroups: [{ docName: 'Security.pdf', chunks }],
      reportType: 'business',
      topic: 'Security Posture'
    });
    assert.match(report.report, /business Report/i);
    assert.match(report.report, /Security\.pdf/);
  } finally {
    process.env.GEMINI_API_KEY = prevKey;
  }
});

test('Phase 5: Intent classifier routes natural-language tool requests accurately', () => {
  const docCtx = { attachedDocIds: ['507f1f77bcf86cd799439011'] };
  assert.equal(classifyIntent('Make exam notes from this PDF.', docCtx).intent, INTENTS.GENERATE_NOTES);
  assert.equal(classifyIntent('Create 20 MCQs from Chapter 3.', docCtx).intent, INTENTS.GENERATE_QUESTIONS);
  assert.equal(classifyIntent('Analyze this Excel file and find the highest sales month.', docCtx).intent, INTENTS.ANALYZE_DATA);
  assert.equal(classifyIntent('Generate a structured report from this file.', docCtx).intent, INTENTS.GENERATE_REPORT);
});
