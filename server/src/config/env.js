// Validates configuration once at startup so misconfiguration fails loudly, not at 2am.
require('dotenv').config();

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 3000,
  MONGO_URI: process.env.MONGO_URI || process.env.MONGODB_URI || '',
  // Database name; needed when the URI has no /dbname (e.g. Atlas SRV strings)
  DB_NAME: process.env.DB_NAME || undefined,
  JWT_SECRET: process.env.JWT_SECRET || (process.env.NODE_ENV === 'production' ? '' : 'dev-preview-secret-key-not-for-production'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '12h',
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || '',
  UPLOAD_DIR: process.env.UPLOAD_DIR || require('path').join(__dirname, '..', '..', 'uploads'),
  TRUST_PROXY: process.env.TRUST_PROXY || '0',
  LOGIN_RATE_LIMIT: Number(process.env.LOGIN_RATE_LIMIT) || 10,
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || '',
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || '',
  VAPID_SUBJECT: process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
  // Cloudinary for complaint photos (optional; falls back to MongoDB GridFS when not set)
  CLOUDINARY_CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME || '',
  CLOUDINARY_API_KEY: process.env.CLOUDINARY_API_KEY || '',
  CLOUDINARY_API_SECRET: process.env.CLOUDINARY_API_SECRET || '',
  CLOUDINARY_FOLDER: process.env.CLOUDINARY_FOLDER || 'dnh-lab-complaints',
};
env.isProd = env.NODE_ENV === 'production';

const problems = [];
if (!env.MONGO_URI) console.warn('Warning: MONGO_URI not set - running with MongoDB offline fallback');
if (!env.JWT_SECRET) problems.push('JWT_SECRET is required in production');
else if (env.isProd && (env.JWT_SECRET.length < 32 || /change-this/i.test(env.JWT_SECRET)))
  problems.push('JWT_SECRET must be a random string of at least 32 characters in production');
if (env.isProd && !env.VAPID_PUBLIC_KEY)
  console.warn('Warning: VAPID keys not set - phone/browser push notifications are disabled (run: npm run vapid)');
if (problems.length) {
  console.error('Configuration error:\n - ' + problems.join('\n - '));
  process.exit(1);
}

module.exports = env;
