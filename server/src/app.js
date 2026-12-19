const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const morgan = require('morgan');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const env = require('./config/env');
const { protect, allow } = require('./middleware/auth');
const usersRouter = require('./routes/users');

const app = express();

app.disable('x-powered-by');
// Behind Nginx / a load balancer, so req.ip is the real client IP (needed for rate limiting)
app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY);
// Flat query strings only: ?status[$ne]=x can never become an object
app.set('query parser', 'simple');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: env.isProd ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
}));
// Frontend on another domain (e.g. Netlify) -> allow only that origin. JWT is sent in a header, no cookies.
if (env.CLIENT_ORIGIN)
  app.use(cors({ origin: env.CLIENT_ORIGIN.split(',').map((s) => s.trim().replace(/\/$/, '')), exposedHeaders: ['Content-Disposition'], maxAge: 86400 }));
app.use(compression());
if (env.NODE_ENV !== 'test') app.use(morgan(env.isProd ? 'combined' : 'dev'));
app.use(express.json({ limit: '2mb' }));

// General API rate limit per IP (the login route has its own, stricter one). Generous, because a whole
// school lab can share one public IP. Health checks are exempt so uptime monitors never get blocked.
app.use('/api', rateLimit({
  windowMs: 60 * 1000,
  limit: env.API_RATE_LIMIT,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => env.NODE_ENV === 'test' || req.path === '/health',
  message: { message: 'Too many requests. Please wait a minute and try again.' },
}));

// Personal/government data must not be kept in browser or proxy caches (shared lab PCs).
// Routes that serve images set their own private cache header afterwards.
app.use('/api', (req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

app.get('/api/health', (req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ ok, db: ok ? 'up' : 'down', uptime: Math.round(process.uptime()) });
});
app.use('/api/auth', require('./routes/auth'));
// Complaint module (lab complaints raised by school users, handled by the UT admin)
app.use('/api/dashboard', protect, allow('admin', 'teacher'), require('./routes/dashboard'));
app.use('/api/components', protect, require('./routes/components'));
app.use('/api/complaints', protect, allow('admin', 'teacher'), require('./routes/complaints'));
// ICT Lab Management & Monitoring
app.use('/api/masters', protect, require('./routes/masters'));
app.use('/api/schools', protect, require('./routes/schools'));
app.use('/api/users', protect, usersRouter());
app.use('/api/teachers', protect, usersRouter({ defaultRole: 'teacher' }));
app.use('/api/submissions', protect, require('./routes/submissions'));
app.use('/api/inspections', protect, require('./routes/inspections'));
app.use('/api/reports', protect, require('./routes/reports'));
app.use('/api/audit', protect, require('./routes/audit'));
app.use('/api/lab-status', protect, require('./routes/labStatus'));
app.use('/api/notifications', protect, require('./routes/notifications'));
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

// Serve the built React app (single deployable unit)
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use('/assets', express.static(path.join(clientDist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(clientDist, { index: false }));
  app.get('*', (req, res) => { res.setHeader('Cache-Control', 'no-cache'); res.sendFile(path.join(clientDist, 'index.html')); });
}
app.use((req, res) => res.status(404).json({ message: 'Not found' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError)
    return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (images/PDF max 5 MB, Excel max 10 MB)'
      : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE' ? 'Too many files attached (maximum 5 per upload, 20 photos per complaint)' : 'Invalid upload' });
  if (err.type === 'entity.too.large') return res.status(413).json({ message: 'Request is too large' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON' });
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || 'value';
    return res.status(409).json({ message: `This ${field === 'udiseCode' ? 'UDISE code' : field} already exists` });
  }
  if (err.name === 'ValidationError')
    return res.status(400).json({ message: Object.values(err.errors).map((e) => e.message).join('. ') });
  if (err.name === 'CastError') return res.status(400).json({ message: `Invalid ${err.path}` });
  if (err.status && err.status < 500) return res.status(err.status).json({ message: err.message });
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

module.exports = app;
