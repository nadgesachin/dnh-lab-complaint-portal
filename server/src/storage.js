// Complaint photo storage.
//  - Cloudinary (when CLOUDINARY_* env vars are set): uploaded as *authenticated* (private) assets.
//    Browsers never get a Cloudinary URL - the API checks permissions, then proxies the image.
//  - MongoDB GridFS otherwise (works offline / in tests, survives redeploys).
//  - Legacy: files saved on local disk by early versions.
// Stored value in complaint.image:  "cld:<public_id>" | "<24-hex GridFS id>" | "<filename>"
const https = require('https');
const fs = require('fs');
const path = require('path');
const { Readable } = require('stream');
const mongoose = require('mongoose');
const cloudinary = require('cloudinary').v2;
const env = require('./config/env');

const useCloudinary = !!(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
if (useCloudinary)
  cloudinary.config({ cloud_name: env.CLOUDINARY_CLOUD_NAME, api_key: env.CLOUDINARY_API_KEY, api_secret: env.CLOUDINARY_API_SECRET, secure: true });

const CLD = 'cld:';
const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'images' });
const isGridId = (v) => typeof v === 'string' && /^[a-f\d]{24}$/i.test(v);

function saveToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const up = cloudinary.uploader.upload_stream(
      { folder: env.CLOUDINARY_FOLDER, type: 'authenticated', resource_type: 'image', overwrite: false, unique_filename: true },
      (err, result) => (err ? reject(err) : resolve(CLD + result.public_id))
    );
    Readable.from(buffer).pipe(up);
  });
}

function saveToGridFS(buffer, contentType, meta) {
  return new Promise((resolve, reject) => {
    const up = bucket().openUploadStream(`complaint-${Date.now()}`, { metadata: { contentType, ...meta } });
    Readable.from(buffer).pipe(up).on('error', reject).on('finish', () => resolve(String(up.id)));
  });
}

// A Cloudinary problem (outage, quota, wrong key permissions) must never stop a teacher from
// filing a complaint: fall back to GridFS and log loudly so the admin/dev can fix the config.
async function saveImage(buffer, contentType, meta = {}) {
  if (useCloudinary && contentType !== 'application/pdf') {
    try { return await saveToCloudinary(buffer); }
    catch (e) {
      console.error(`[storage] Cloudinary upload failed (${e.http_code || ''} ${e.message}) - saved to GridFS instead. ` +
        'If this is 403 "missing permissions", give the API key upload/create permission in Cloudinary settings.');
    }
  }
  return saveToGridFS(buffer, contentType, meta);
}

async function deleteImage(id) {
  try {
    if (typeof id === 'string' && id.startsWith(CLD))
      await cloudinary.uploader.destroy(id.slice(CLD.length), { type: 'authenticated', resource_type: 'image', invalidate: true });
    else if (isGridId(id)) await bucket().delete(new mongoose.Types.ObjectId(id));
  } catch (e) { console.error('deleteImage failed:', e.message); }
}

async function sendImage(id, res) {
  if (typeof id === 'string' && id.startsWith(CLD)) {
    if (!useCloudinary) return res.sendStatus(404);
    const url = cloudinary.url(id.slice(CLD.length), { type: 'authenticated', sign_url: true, secure: true, resource_type: 'image' });
    return https.get(url, (up) => {
      if (up.statusCode !== 200) { up.resume(); return res.sendStatus(up.statusCode === 404 ? 404 : 502); }
      res.setHeader('Content-Type', up.headers['content-type'] || 'image/jpeg');
      if (up.headers['content-length']) res.setHeader('Content-Length', up.headers['content-length']);
      up.pipe(res);
    }).on('error', () => res.headersSent ? res.end() : res.sendStatus(502));
  }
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

module.exports = { saveImage, deleteImage, sendImage, useCloudinary };
