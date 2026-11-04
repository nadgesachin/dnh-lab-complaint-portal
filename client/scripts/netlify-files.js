// Writes Netlify _redirects and _headers into dist/ after `vite build`.
// The CSP allows API calls only to VITE_API_URL (the Render backend).
import { writeFileSync } from 'node:fs';

const api = (process.env.VITE_API_URL || '').replace(/\/$/, '');
if (!api) { console.error('VITE_API_URL is required for a Netlify build'); process.exit(1); }

writeFileSync('dist/_redirects', '/*  /index.html  200\n');

const csp = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob:",
  `connect-src 'self' ${api}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

writeFileSync('dist/_headers', `/*
  Content-Security-Policy: ${csp}
  X-Frame-Options: DENY
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(self), geolocation=(), microphone=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains

/assets/*
  Cache-Control: public, max-age=31536000, immutable

/index.html
  Cache-Control: no-cache

/sw.js
  Cache-Control: no-cache
`);
console.log('Netlify _redirects/_headers written (API:', api + ')');
