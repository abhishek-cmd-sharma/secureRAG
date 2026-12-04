import fs from 'fs';
import path from 'path';
import * as XLSX from 'xlsx';

const MAX_ANALYSIS_ROWS = 50000;

function median(sorted) {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function pearsonCorrelation(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0, sumY2 = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
    sumXY += xs[i] * ys[i];
    sumX2 += xs[i] * xs[i];
    sumY2 += ys[i] * ys[i];
  }
  const num = n * sumXY - sumX * sumY;
  const den = Math.sqrt((n * sumX2 - sumX * sumX) * (n * sumY2 - sumY * sumY));
  if (!den || !Number.isFinite(den)) return null;
  return Number((num / den).toFixed(3));
}

/**
 * Deterministically analyzes a 2D array of rows from a CSV or XLSX sheet.
 * Computes row/column counts, data types, missing values, duplicates,
 * numeric stats (min, max, avg, median, sum, stdDev), IQR outliers,
 * top/bottom records, category comparisons, trends, and correlations.
 */
export function analyzeSheetRows(sheetName, rows, options = {}) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return {
      sheetName,
      empty: true,
      rowCount: 0,
      columnCount: 0,
      message: `Sheet "${sheetName}" contains no data.`
    };
  }

  const headers = (rows[0] || []).map((h, i) => String(h ?? `Column_${i + 1}`).trim() || `Column_${i + 1}`);
  const rawDataRows = rows.slice(1, MAX_ANALYSIS_ROWS + 1).filter(
    r => Array.isArray(r) && r.some(c => c !== null && c !== undefined && String(c).trim() !== '')
  );

  const truncated = rows.length - 1 > MAX_ANALYSIS_ROWS;
  const rowCount = rawDataRows.length;
  const columnCount = headers.length;

  if (rowCount === 0) {
    return {
      sheetName,
      empty: true,
      rowCount: 0,
      columnCount,
      headers,
      message: `Sheet "${sheetName}" has headers (${headers.join(', ')}) but 0 data rows.`
    };
  }

  // Duplicate detection
  const seenRows = new Set();
  let duplicateCount = 0;
  for (const r of rawDataRows) {
    const key = JSON.stringify(headers.map((_, idx) => String(r[idx] ?? '').trim()));
    if (seenRows.has(key)) duplicateCount++;
    else seenRows.add(key);
  }

  // Per-column stats
  const columns = {};
  const numericCols = [];
  const categoricalCols = [];
  let totalMissing = 0;

  headers.forEach((col, colIdx) => {
    let missingCount = 0;
    const nums = [];
    const numericPairs = [];
    const freq = new Map();

    rawDataRows.forEach((r, rowIdx) => {
      const rawVal = r[colIdx];
      const strVal = rawVal === null || rawVal === undefined ? '' : String(rawVal).trim();
      if (strVal === '') {
        missingCount++;
        totalMissing++;
        return;
      }

      const cleanedNum = Number(strVal.replace(/[$,%]/g, '').replace(/,/g, ''));
      if (Number.isFinite(cleanedNum) && !/^\d{4}-\d{2}-\d{2}/.test(strVal)) {
        nums.push(cleanedNum);
        numericPairs.push({ rowIdx, val: cleanedNum, row: r });
      } else {
        freq.set(strVal, (freq.get(strVal) || 0) + 1);
      }
    });

    const isNumeric = nums.length > 0 && nums.length >= (rowCount - missingCount) * 0.7;
    if (isNumeric) {
      numericCols.push({ col, colIdx, nums, numericPairs });
      const sorted = [...nums].sort((a, b) => a - b);
      const sum = nums.reduce((a, b) => a + b, 0);
      const mean = sum / nums.length;
      const med = median(sorted);
      const variance = nums.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / nums.length;
      const stdDev = Math.sqrt(variance);

      // IQR outliers
      const q1 = median(sorted.slice(0, Math.floor(sorted.length / 2)));
      const q3 = median(sorted.slice(Math.ceil(sorted.length / 2)));
      const iqr = q3 - q1;
      const lowerFence = q1 - 1.5 * iqr;
      const upperFence = q3 + 1.5 * iqr;
      const outliers = sorted.filter(v => v < lowerFence || v > upperFence);

      // Trend (first half vs second half)
      let trend = 'stable';
      let trendPct = 0;
      if (nums.length >= 4) {
        const half = Math.floor(nums.length / 2);
        const firstAvg = nums.slice(0, half).reduce((a, b) => a + b, 0) / half;
        const secondAvg = nums.slice(half).reduce((a, b) => a + b, 0) / (nums.length - half);
        if (firstAvg !== 0) {
          trendPct = Number((((secondAvg - firstAvg) / Math.abs(firstAvg)) * 100).toFixed(1));
          trend = trendPct > 5 ? 'increasing' : trendPct < -5 ? 'decreasing' : 'stable';
        }
      }

      columns[col] = {
        type: 'numeric',
        count: nums.length,
        missing: missingCount,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        mean: Number(mean.toFixed(2)),
        median: Number(med.toFixed(2)),
        sum: Number(sum.toFixed(2)),
        stdDev: Number(stdDev.toFixed(2)),
        outlierCount: outliers.length,
        outliers: outliers.slice(0, 5),
        trend,
        trendPct
      };
    } else {
      categoricalCols.push({ col, colIdx, freq });
      const topValues = Array.from(freq.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([value, count]) => ({ value, count }));

      columns[col] = {
        type: 'categorical',
        nonEmpty: rowCount - missingCount,
        missing: missingCount,
        uniqueCount: freq.size,
        topValues
      };
    }
  });

  // Top & Bottom records by primary numeric column
  const topN = Math.min(Math.max(1, Number(options.topN) || 5), 10);
  let topRecords = [];
  let bottomRecords = [];
  let primaryMetric = null;

  if (numericCols.length > 0) {
    const primary = numericCols[0];
    primaryMetric = primary.col;
    const sortedPairs = [...primary.numericPairs].sort((a, b) => b.val - a.val);
    const mapRowObj = (r) => {
      const obj = {};
      headers.forEach((h, i) => { obj[h] = r[i] ?? ''; });
      return obj;
    };
    topRecords = sortedPairs.slice(0, topN).map(p => mapRowObj(p.row));
    bottomRecords = sortedPairs.slice(-topN).reverse().map(p => mapRowObj(p.row));
  }

  // Category comparison (prefer categorical column with fewest repeated groups >= 2)
  let categoryComparison = [];
  if (categoricalCols.length > 0 && numericCols.length > 0) {
    const groupCandidates = categoricalCols
      .filter(c => c.freq.size >= 2 && c.freq.size < rowCount)
      .sort((a, b) => a.freq.size - b.freq.size);
    const catCol = groupCandidates[0] || categoricalCols[0];
    const numCol = numericCols[0];
    const grouped = new Map();
    for (const r of rawDataRows) {
      const catVal = String(r[catCol.colIdx] ?? '').trim() || '(Missing)';
      const rawNum = String(r[numCol.colIdx] ?? '').trim();
      if (rawNum === '') continue;
      const numVal = Number(rawNum.replace(/[$,%]/g, '').replace(/,/g, ''));
      if (!Number.isFinite(numVal)) continue;
      const cur = grouped.get(catVal) || { category: catVal, count: 0, sum: 0 };
      cur.count++;
      cur.sum += numVal;
      grouped.set(catVal, cur);
    }
    categoryComparison = Array.from(grouped.values())
      .map(g => ({
        category: g.category,
        count: g.count,
        sum: Number(g.sum.toFixed(2)),
        avg: Number((g.sum / g.count).toFixed(2))
      }))
      .sort((a, b) => b.sum - a.sum)
      .slice(0, 10);
  }

  // Correlations between first up to 4 numeric columns
  const correlations = [];
  for (let i = 0; i < Math.min(numericCols.length, 4); i++) {
    for (let j = i + 1; j < Math.min(numericCols.length, 4); j++) {
      const colA = numericCols[i];
      const colB = numericCols[j];
      const xs = [];
      const ys = [];
      for (const r of rawDataRows) {
        const rawA = String(r[colA.colIdx] ?? '').trim();
        const rawB = String(r[colB.colIdx] ?? '').trim();
        if (rawA === '' || rawB === '') continue;
        const a = Number(rawA.replace(/[$,%]/g, '').replace(/,/g, ''));
        const b = Number(rawB.replace(/[$,%]/g, '').replace(/,/g, ''));
        if (Number.isFinite(a) && Number.isFinite(b)) {
          xs.push(a);
          ys.push(b);
        }
      }
      const corr = pearsonCorrelation(xs, ys);
      if (corr !== null) {
        correlations.push({ pair: `${colA.col} vs ${colB.col}`, r: corr });
      }
    }
  }

  return {
    sheetName,
    empty: false,
    rowCount,
    columnCount,
    truncatedToMaxRows: truncated,
    headers,
    totalMissing,
    duplicateCount,
    columns,
    primaryMetric,
    topRecords,
    bottomRecords,
    categoryComparison,
    correlations
  };
}

/**
 * Formats computed sheet analysis into clean Markdown tables & statistics.
 */
export function formatAnalysisMarkdown(fileName, sheetAnalyses) {
  const sections = [`## Data Analysis Report: ${fileName}`];

  for (const s of sheetAnalyses) {
    if (s.empty) {
      sections.push(`### Sheet: ${s.sheetName}\n${s.message}`);
      continue;
    }

    const colTable = [
      '| Column | Type | Missing | Summary / Stats |',
      '| --- | --- | --- | --- |',
      ...Object.entries(s.columns).map(([name, c]) => {
        if (c.type === 'numeric') {
          return `| ${name} | numeric | ${c.missing} | min=${c.min}, max=${c.max}, avg=${c.mean}, median=${c.median}, sum=${c.sum}, outliers=${c.outlierCount}, trend=${c.trend} (${c.trendPct}%) |`;
        }
        const topStr = c.topValues.map(t => `${t.value} (${t.count})`).join(', ') || '—';
        return `| ${name} | categorical | ${c.missing} | unique=${c.uniqueCount}; top: ${topStr} |`;
      })
    ].join('\n');

    let block = `### Sheet: ${s.sheetName}
- **Rows**: ${s.rowCount}${s.truncatedToMaxRows ? ` (capped at ${MAX_ANALYSIS_ROWS})` : ''} | **Columns**: ${s.columnCount}
- **Missing Values**: ${s.totalMissing} | **Duplicate Rows**: ${s.duplicateCount}

#### Column Statistics
${colTable}`;

    if (s.topRecords.length > 0 && s.primaryMetric) {
      const hdr = s.headers.slice(0, 6);
      const topTbl = [
        `| ${hdr.join(' | ')} |`,
        `| ${hdr.map(() => '---').join(' | ')} |`,
        ...s.topRecords.map(rec => `| ${hdr.map(h => String(rec[h] ?? '')).join(' | ')} |`)
      ].join('\n');
      block += `\n\n#### Top ${s.topRecords.length} Records (by ${s.primaryMetric})\n${topTbl}`;
    }

    if (s.categoryComparison.length > 0) {
      const catTbl = [
        '| Category | Count | Sum | Average |',
        '| --- | --- | --- | --- |',
        ...s.categoryComparison.map(c => `| ${c.category} | ${c.count} | ${c.sum} | ${c.avg} |`)
      ].join('\n');
      block += `\n\n#### Category Comparison\n${catTbl}`;
    }

    if (s.correlations.length > 0) {
      block += `\n\n#### Numeric Correlations\n${s.correlations.map(c => `- **${c.pair}**: r = ${c.r}`).join('\n')}`;
    }

    sections.push(block);
  }

  return sections.join('\n\n---\n\n');
}

/**
 * Loads and deterministically analyzes a CSV or XLSX file from disk.
 */
export function analyzeTabularFile(filePath, originalFileName = '', options = {}) {
  if (!filePath || !fs.existsSync(filePath)) {
    throw new Error('Source data file is not available on disk for statistical analysis.');
  }

  const ext = path.extname(originalFileName || filePath).toLowerCase();
  const buf = fs.readFileSync(filePath);
  if (buf.length === 0) {
    throw new Error('Empty data file: 0 bytes.');
  }

  let workbook;
  if (ext === '.csv') {
    workbook = XLSX.read(buf.toString('utf8'), { type: 'string' });
  } else if (ext === '.xlsx') {
    workbook = XLSX.read(buf, { type: 'buffer' });
  } else {
    throw new Error(`Unsupported tabular format "${ext}". Only CSV and XLSX are supported.`);
  }

  const targetSheets = options.sheetName && workbook.SheetNames.includes(options.sheetName)
    ? [options.sheetName]
    : workbook.SheetNames;

  if (!targetSheets || targetSheets.length === 0) {
    throw new Error('Workbook contains no sheets.');
  }

  const analyses = targetSheets.map(name => {
    const sheet = workbook.Sheets[name];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    return analyzeSheetRows(name, rows, options);
  });

  return {
    fileName: originalFileName || path.basename(filePath),
    sheetCount: analyses.length,
    sheets: analyses,
    markdown: formatAnalysisMarkdown(originalFileName || path.basename(filePath), analyses)
  };
}
