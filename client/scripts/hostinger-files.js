// Writes Apache/LiteSpeed config (.htaccess) into dist/ for Hostinger shared hosting.
// Replaces Netlify's _redirects/_headers: SPA fallback, HTTPS, security headers, caching, gzip.
import { writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';

const api = (process.env.VITE_API_URL || '').replace(/\/$/, '');
if (!api) { console.error('VITE_API_URL is required for a Hostinger build'); process.exit(1); }

// Netlify-only files are useless on Apache
for (const f of ['dist/_redirects', 'dist/_headers', 'dist/assetlinks.json']) if (existsSync(f)) rmSync(f);

const csp = [
  "default-src 'self'", "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:", "img-src 'self' data: blob:",
  `connect-src 'self' ${api}`, "worker-src 'self'", "manifest-src 'self'",
  "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');

writeFileSync('dist/.htaccess', `# DNH Lab Complaint Portal - Hostinger (Apache/LiteSpeed)
Options -MultiViews -Indexes
DirectoryIndex index.html

<IfModule mod_rewrite.c>
  RewriteEngine On
  # Force HTTPS (needed for login security, service worker and push notifications)
  RewriteCond %{HTTPS} !=on
  RewriteCond %{HTTP:X-Forwarded-Proto} !=https
  RewriteRule ^ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
  # Serve real files/folders as-is; send every other path to the React app
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]
  RewriteRule ^ index.html [L]
</IfModule>

AddType application/manifest+json .webmanifest
AddType application/json .json
AddType image/webp .webp

<IfModule mod_headers.c>
  Header always set Content-Security-Policy "${csp}"
  Header always set X-Frame-Options "DENY"
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"
  Header always set Permissions-Policy "camera=(self), geolocation=(), microphone=()"
  Header always set Strict-Transport-Security "max-age=31536000; includeSubDomains"
  <FilesMatch "^(index\\.html|sw\\.js|manifest\\.webmanifest)$">
    Header set Cache-Control "no-cache"
  </FilesMatch>
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css text/javascript application/javascript application/json image/svg+xml application/manifest+json
</IfModule>
`);

// Hashed build assets never change -> cache for a year
mkdirSync('dist/assets', { recursive: true });
writeFileSync('dist/assets/.htaccess', `<IfModule mod_headers.c>
  Header set Cache-Control "public, max-age=31536000, immutable"
</IfModule>
`);

// Android app verification file must be served as JSON
if (existsSync('dist/.well-known')) writeFileSync('dist/.well-known/.htaccess', `<IfModule mod_headers.c>
  Header set Content-Type "application/json"
  Header set Access-Control-Allow-Origin "*"
</IfModule>
`);
console.log('Hostinger .htaccess written (API:', api + ')');
