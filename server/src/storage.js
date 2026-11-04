// Complaint photos are stored in MongoDB (GridFS) so they survive redeploys on hosts
// with temporary disks (Render/Heroku free tiers) and are included in database backups.
const mongoose = require('mongoose');
const fs = require('fs');
const { Readable } = require('stream');
const env = require('./config/env');
const path = require('path');

const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'images' });
const isGridId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

async function saveImage(buffer, contentType, meta = {}) {
  return new Promise((resolve, reject) => {
    const up = bucket().openUploadStream(`complaint-${Date.now()}`, { metadata: { contentType, ...meta } });
    Readable.from(buffer).pipe(up).on('error', reject).on('finish', () => resolve(String(up.id)));
  });
}

async function deleteImage(id) {
  if (isGridId(id)) await bucket().delete(new mongoose.Types.ObjectId(id)).catch(() => {});
}

// Streams an image to the response. Supports legacy files saved on disk by older versions.
async function sendImage(id, res) {
  if (isGridId(id)) {
    const [file] = await bucket().find({ _id: new mongoose.Types.ObjectId(id) }).limit(1).toArray();
    if (!file) return res.sendStatus(404);
    res.setHeader('Content-Type', file.metadata?.contentType || 'image/jpeg');
    res.setHeader('Content-Length', file.length);
    return bucket().openDownloadStream(file._id).on('error', () => res.end()).pipe(res);
  }
  const p = path.join(env.UPLOAD_DIR, path.basename(String(id)));
  if (!fs.existsSync(p)) return res.sendStatus(404);
  return res.sendFile(p);
}

module.exports = { saveImage, deleteImage, sendImage };
