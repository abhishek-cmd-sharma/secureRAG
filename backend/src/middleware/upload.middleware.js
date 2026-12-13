import fs from 'fs';
import os from 'os';
import path from 'path';
import multer from 'multer';
import crypto from 'crypto';

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(os.tmpdir(), 'astrix_uploads');
const MAX_UPLOAD_SIZE_MB = parseInt(process.env.MAX_UPLOAD_SIZE_MB || '20', 10);

if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export const SUPPORTED_EXTENSIONS = new Set([
  '.pdf', '.docx', '.txt', '.md', '.csv', '.xlsx', '.pptx', '.png', '.jpg', '.jpeg'
]);

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/markdown',
  'text/x-markdown',
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'application/octet-stream' // Validated strictly by magic bytes after upload
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOAD_DIR);
  },
  filename: (_req, file, cb) => {
    const safeOriginal = path.basename(file.originalname || 'file');
    const ext = path.extname(safeOriginal).toLowerCase();
    const safeExt = SUPPORTED_EXTENSIONS.has(ext) ? ext : '';
    const randomKey = crypto.randomBytes(16).toString('hex');
    cb(null, `doc_${Date.now()}_${randomKey}${safeExt}`);
  }
});

const fileFilter = (_req, file, cb) => {
  const safeOriginal = path.basename(file.originalname || '');
  const ext = path.extname(safeOriginal).toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (!SUPPORTED_EXTENSIONS.has(ext)) {
    const err = new Error(`Unsupported file extension "${ext || 'none'}". Supported formats: PDF, DOCX, TXT, MD, CSV, XLSX, PPTX, PNG, JPG, JPEG.`);
    err.statusCode = 400;
    return cb(err, false);
  }

  if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
    const err = new Error(`Unsupported MIME type "${mime}".`);
    err.statusCode = 400;
    return cb(err, false);
  }

  cb(null, true);
};

/**
 * Validates uploaded file contents against expected magic-byte signatures & non-empty rules.
 * Never trusts browser-supplied filename or MIME type alone.
 */
export function validateUploadedFileSignature(filePath, originalFileName = '') {
  const resolved = path.resolve(filePath);
  const resolvedDir = path.resolve(UPLOAD_DIR);
  if (!resolved.startsWith(resolvedDir) && process.env.NODE_ENV !== 'test') {
    throw new Error('Security Error: Invalid file storage path.');
  }

  const stat = fs.statSync(resolved);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error('Empty file rejected: Uploaded file contains 0 bytes.');
  }

  const ext = path.extname(path.basename(originalFileName || filePath)).toLowerCase();
  const fd = fs.openSync(resolved, 'r');
  const header = Buffer.alloc(Math.min(16, stat.size));
  try {
    fs.readSync(fd, header, 0, header.length, 0);
  } finally {
    fs.closeSync(fd);
  }

  if (ext === '.pdf') {
    if (header.length < 5 || header.subarray(0, 5).toString('ascii') !== '%PDF-') {
      throw new Error('Invalid PDF file: Missing %PDF- magic-byte signature.');
    }
    return;
  }

  if (ext === '.docx' || ext === '.xlsx' || ext === '.pptx') {
    const isZip = header.length >= 4 && header[0] === 0x50 && header[1] === 0x4b &&
      (header[2] === 0x03 || header[2] === 0x05 || header[2] === 0x07);
    if (!isZip) {
      throw new Error(`Invalid ${ext.toUpperCase()} file: Expected OOXML ZIP signature.`);
    }
    return;
  }

  if (ext === '.png') {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (header.length < 8 || !header.subarray(0, 8).equals(pngSig)) {
      throw new Error('Invalid PNG file: Missing PNG magic-byte signature.');
    }
    return;
  }

  if (ext === '.jpg' || ext === '.jpeg') {
    if (header.length < 3 || header[0] !== 0xff || header[1] !== 0xd8 || header[2] !== 0xff) {
      throw new Error('Invalid JPEG file: Missing JPEG magic-byte signature.');
    }
    return;
  }

  if (ext === '.txt' || ext === '.md' || ext === '.csv') {
    // Sample first 4KB to reject binary files disguised as text/CSV
    const sampleSize = Math.min(4096, stat.size);
    const sampleBuf = Buffer.alloc(sampleSize);
    const fd2 = fs.openSync(resolved, 'r');
    try {
      fs.readSync(fd2, sampleBuf, 0, sampleSize, 0);
    } finally {
      fs.closeSync(fd2);
    }
    if (sampleBuf.includes(0x00)) {
      throw new Error(`Invalid ${ext.toUpperCase()} file: Binary NUL bytes detected in text document.`);
    }
  }
}

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_SIZE_MB * 1024 * 1024,
    files: 10
  },
  fileFilter
});

export { UPLOAD_DIR, MAX_UPLOAD_SIZE_MB };
