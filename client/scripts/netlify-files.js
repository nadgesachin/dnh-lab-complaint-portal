// Writes Netlify _redirects and _headers into dist/ after `vite build`.
// The CSP allows API calls only to VITE_API_URL (the Render backend).
import { writeFileSync, existsSync, copyFileSync } from 'node:fs';

const api = (process.env.VITE_API_URL || 'https://dnh-lab-complaints-api.onrender.com').replace(/\/$/, '');
if (!api) { console.error('VITE_API_URL is required for a Netlify build'); process.exit(1); }

// Netlify skips dot-folders in zip deploys, so serve Android's Digital Asset Links file via a rewrite.
// It must come before the SPA fallback, otherwise Android gets index.html and app verification fails.
const hasAssetLinks = existsSync('dist/.well-known/assetlinks.json');
if (hasAssetLinks) copyFileSync('dist/.well-known/assetlinks.json', 'dist/assetlinks.json');
writeFileSync('dist/_redirects', (hasAssetLinks ? '/.well-known/assetlinks.json  /assetlinks.json  200!\n' : '') + '/*  /index.html  200\n');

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

/assetlinks.json
  Content-Type: application/json
  Access-Control-Allow-Origin: *

/.well-known/assetlinks.json
  Content-Type: application/json
  Access-Control-Allow-Origin: *
`);
console.log('Netlify _redirects/_headers written (API:', api + ')');
