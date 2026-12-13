import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';

const DEFAULT_BUCKET = 'astrix_uploads';
export const UPLOADS_BUCKET = 'astrix_uploads';
export const DELIVERABLES_BUCKET = 'astrix_deliverables';

function getBucket(bucketName = DEFAULT_BUCKET) {
  const db = mongoose.connection?.db;
  if (!db) {
    throw new Error('MongoDB connection is not initialized for GridFS.');
  }
  return new mongoose.mongo.GridFSBucket(db, {
    bucketName,
    chunkSizeBytes: 255 * 1024 // 255 KB streaming chunks (low RAM footprint for 512 MB instances)
  });
}

function toObjectId(id) {
  if (!id) return null;
  if (id instanceof mongoose.Types.ObjectId) return id;
  if (!mongoose.Types.ObjectId.isValid(String(id))) return null;
  return new mongoose.Types.ObjectId(String(id));
}

export function uploadFileToGridFS(filePath, { bucketName = UPLOADS_BUCKET, filename, contentType, metadata = {} } = {}) {
  return new Promise((resolve, reject) => {
    const bucket = getBucket(bucketName);
    const uploadStream = bucket.openUploadStream(filename || path.basename(filePath), {
      contentType: contentType || 'application/octet-stream',
      metadata
    });

    const readStream = fs.createReadStream(filePath);
    readStream.on('error', reject);
    uploadStream.on('error', reject);
    uploadStream.on('finish', () => resolve(String(uploadStream.id)));
    readStream.pipe(uploadStream);
  });
}

export function uploadBufferToGridFS(buffer, { bucketName = DELIVERABLES_BUCKET, filename, contentType, metadata = {} } = {}) {
  return new Promise((resolve, reject) => {
    const bucket = getBucket(bucketName);
    const uploadStream = bucket.openUploadStream(filename || `file_${Date.now()}`, {
      contentType: contentType || 'application/octet-stream',
      metadata
    });

    uploadStream.on('error', reject);
    uploadStream.on('finish', () => resolve(String(uploadStream.id)));
    uploadStream.end(buffer);
  });
}

export function openGridFSDownloadStream(fileId, bucketName = UPLOADS_BUCKET) {
  const oid = toObjectId(fileId);
  if (!oid) {
    throw new Error('Invalid GridFS file ID.');
  }
  const bucket = getBucket(bucketName);
  return bucket.openDownloadStream(oid);
}

export async function gridFSFileExists(fileId, bucketName = UPLOADS_BUCKET) {
  const oid = toObjectId(fileId);
  if (!oid) return false;
  const bucket = getBucket(bucketName);
  const files = await bucket.find({ _id: oid }).limit(1).toArray();
  return files.length > 0;
}

export function downloadGridFSToTempFile(fileId, bucketName = UPLOADS_BUCKET, ext = '') {
  return new Promise((resolve, reject) => {
    const safeExt = ext && ext.startsWith('.') ? ext : ext ? `.${ext}` : '';
    const tempPath = path.join(
      os.tmpdir(),
      `astrix_gf_${Date.now()}_${crypto.randomBytes(8).toString('hex')}${safeExt}`
    );

    const downloadStream = openGridFSDownloadStream(fileId, bucketName);
    const writeStream = fs.createWriteStream(tempPath);

    const cleanupOnError = (err) => {
      try { if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath); } catch {}
      reject(err);
    };

    downloadStream.on('error', cleanupOnError);
    writeStream.on('error', cleanupOnError);
    writeStream.on('finish', () => resolve(tempPath));
    downloadStream.pipe(writeStream);
  });
}

export async function deleteGridFSFile(fileId, bucketName = UPLOADS_BUCKET) {
  const oid = toObjectId(fileId);
  if (!oid) return false;
  const bucket = getBucket(bucketName);
  try {
    await bucket.delete(oid);
    return true;
  } catch (err) {
    if (/FileNotFound/i.test(err.message)) {
      return false;
    }
    throw err;
  }
}

export function safeUnlinkTemp(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } catch {
    // Non-fatal temp cleanup
  }
}
