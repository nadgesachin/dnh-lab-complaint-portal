# DNH ICT Lab Management & Monitoring System (with Lab Complaint Portal)

**Live:** https://dnh-lab-complaints.netlify.app (UI, Netlify) · API: https://dnh-lab-complaints-api.onrender.com (Render, free tier) · DB: MongoDB Atlas

Complaint management for computer labs across Dadra & Nagar Haveli schools.
React (Vite) · Node/Express · MongoDB · JWT auth with role-based access (Admin / Teacher).

## Local development

Requirements: Node 16.17+ (20 LTS recommended) and MongoDB on `127.0.0.1:27017`.

```bash
npm run install:all
npm run seed            # admin + lab components + demo school/teacher (dev only)
npm run dev:server      # API  → http://localhost:5000
npm run dev:client      # UI   → http://localhost:5173
npm test                # API test suite (uses a separate *_test database)
```

Dev logins: `admin / admin123`, `teacher1 / teacher123`.

## Production deployment

### Current setup — Netlify (UI) + Render (API) + MongoDB Atlas
- **API (Render):** service `dnh-lab-complaints-api`, root `server/`, auto-deploys on every push to `main` (see `render.yaml`).
  Env vars live in the Render dashboard: `MONGODB_URI`, `DB_NAME=dnh_lab_complaints`, `JWT_SECRET`, `CLIENT_ORIGIN`,
  `VAPID_*`, `CLOUDINARY_*`, `TRUST_PROXY=1`, `NODE_ENV=production`.
- **UI (Netlify):** site `dnh-lab-complaints`. Build: `cd client && VITE_API_URL=https://dnh-lab-complaints-api.onrender.com npm run build:netlify`,
  then deploy `client/dist` (or link the repo in Netlify — `netlify.toml` is ready; set `VITE_API_URL` there).
- **Free-tier note:** Render sleeps after 15 min idle; the first request then takes ~30–60 s (the UI shows a
  “Connecting to server…” banner). Upgrade the Render plan or add an uptime pinger on `/api/health` to avoid this.
- **Atlas:** allow Render's outbound IPs (or 0.0.0.0/0) in Network Access. Seed once:
  `MONGO_URI=<atlas uri> DB_NAME=dnh_lab_complaints NODE_ENV=production JWT_SECRET=<…> node server/src/seed.js --schools`
  (note: `MONGO_URI` takes precedence over `MONGODB_URI`, and `server/.env` is loaded for unset vars).

### Hostinger (shared hosting) — frontend
```bash
cd client
npm install
VITE_API_URL=https://dnh-lab-complaints-api.onrender.com npm run build:hostinger
```
Upload the **contents** of `client/dist/` (including the hidden `.htaccess` and `.well-known/`) into `public_html/`
(hPanel → File Manager → upload the zip → Extract). The generated `.htaccess` handles SPA routing, HTTPS redirect,
security headers, caching and gzip. Enable SSL for the domain in hPanel, then add the domain to the API's
`CLIENT_ORIGIN` on Render (comma-separated), otherwise the browser blocks API calls (CORS).

### Complaint photos
Stored on **Cloudinary as private (authenticated) assets** when `CLOUDINARY_*` is set; the API checks permissions and
proxies the image, so photo URLs are never exposed. If Cloudinary fails (outage, quota, key without *create* permission)
the photo is saved to **MongoDB GridFS** instead and an error is logged — complaint submission never breaks.
Without Cloudinary config, GridFS is used always.

**Deleting / changing photos:** a teacher can add, replace or delete the photo of their own complaint while it is
*Pending* (once the admin starts work the photo is frozen as evidence). An admin can delete any photo at any time
(e.g. wrong or inappropriate image). Deletion removes the file from Cloudinary/GridFS and is recorded in the timeline.

### Branding
The header and login page show the State Emblem of India (public-domain artwork, `client/public/emblem-*.png`).
Its use is governed by the *State Emblem of India (Prohibition of Improper Use) Act, 2005* — keep it only on the
official department deployment. To also show the Samagra Shiksha logo, put the official file at
`client/public/samagra-logo.png` and build with `VITE_DEPT_LOGO=/samagra-logo.png`.

### Option A — Docker (recommended)
```bash
cp server/.env.example .env      # set JWT_SECRET (48+ random chars) and ADMIN_PASSWORD
docker compose up -d --build
docker compose exec app node src/seed.js   # first time: creates admin + lab components
```
Put Nginx in front for HTTPS (`deploy/nginx.conf`, then `certbot --nginx`).

### Option B — PM2 on a VM
```bash
npm run install:all && npm run build
cp server/.env.example server/.env     # fill in values (NODE_ENV=production)
npm run seed --prefix server           # prints the first admin password if ADMIN_PASSWORD is empty
pm2 start deploy/ecosystem.config.js && pm2 save && pm2 startup
```
The API serves the built React app, so only one process/port (5000) is needed behind Nginx.

### Go-live checklist
- [ ] `NODE_ENV=production`, strong `JWT_SECRET` (the server refuses to start with a weak one)
- [ ] Push notification keys: run `npm run vapid --prefix server` **once**, put the 2 lines in `.env` and keep them forever
      (changing them later silently breaks every existing phone subscription). Set `VAPID_SUBJECT` to a real contact email.
- [ ] HTTPS via Nginx + Let's Encrypt; `TRUST_PROXY=1`
- [ ] MongoDB not exposed to the internet (bind to localhost / Docker network); enable auth if on a shared host
- [ ] `UPLOAD_DIR` on persistent disk
- [ ] Daily backups: `deploy/backup.sh` in cron (MongoDB dump + photos, 14-day retention) — test a restore once
- [ ] Log in as admin, change the password, import schools (CSV), create teacher logins
- [ ] Uptime monitor on `GET /api/health` (returns 503 if the DB is down)

## ICT Lab Management & Monitoring

Implements *ICT Lab Management & Monitoring System – Functional Requirements v1.0* (Samagra Shiksha, DNH & DD).

| Role | Can do |
|---|---|
| `admin` (UT Super Admin) | Everything: users, masters (blocks, academic year), school master, approve/return/re-open, exports, audit log |
| `operator` (District/Block) | Schools in the assigned district (+ block): enter/update data, submit, verify submissions made by others |
| `teacher` (School user) | Own school's ICT data form, inspections & evidence, lab complaints |
| `viewer` | Read-only dashboard, school profiles, reports |
| `auditor` | Read-only + audit log (every change with old/new value, logins, failed logins, exports) |

* **Data form (Sections A–H)** per school per academic year, with the validation rules of section 8
  (counts reconcile with totals, conditional fields, no future dates, UDISE 11 digits & unique, block from master).
* **Workflow**: Draft → Submitted (read-only) → Approved / Returned. Approved data can be re-opened for
  correction with a reason; the last approved figures stay on the dashboard until the correction is approved.
  Operators cannot approve their own submissions. Approval also updates the official school master (Section A).
* **Dashboard** (section 9 KPIs + charts) and **reports** (school summary, computers, devices, internet, staff,
  submission status, not-verified-in-N-months, pending repairs, inspections, district/block summary) are built only
  from approved data and respect all filters; Excel download and Print/PDF.
* **Excel import/export** in the department's 8-sheet *School Data Collection Template* layout
  (`/api/reports/template`, `/api/reports/template-export`, `POST /api/reports/import`). Imports create Drafts and
  never overwrite Submitted/Approved records.
* **Inspections & repairs** with photo/PDF evidence (max 5 × 5 MB, file signature checked).
* Default blocks and the migration of existing schools run automatically at server start (`server/src/migrate.js`).

## Features

**Admin** — dashboard (schools, teachers, complaint counts by status, resolution rate, top components, schools with most open complaints) ·
complaints list with search + filters (school, teacher, component, status, date range) · **Export to Excel (CSV)** with the same filters ·
complaint detail with photo, status update, mandatory remarks for Resolved/Rejected, full timeline ·
schools CRUD + **bulk CSV import** (upsert by UDISE code, per-row error report) · teachers CRUD with generated temporary password,
“copy login message” for WhatsApp/SMS, reset password, enable/disable, last-login · lab components CRUD.

**Schools data** — the 48 DNH government schools (`server/src/data/dnh-schools.js`) are seeded with `seed.js --schools`. UDISE code is optional and can be added later from the Schools page.

**Teacher** — dashboard with own status counts · register complaint (component, optional asset no., description, optional photo —
large phone photos are compressed in the browser before upload) · complaint ID like `DNH-2026-00001` · track own complaints and admin remarks.

## Android app (`android/`)

A **Trusted Web Activity (TWA)**: a tiny launcher that opens the live PWA full-screen in the phone's Chrome engine.
No app code is duplicated — every web deploy updates the app instantly, push notifications and camera upload work as on the web.

- Package: `com.dnhlab.complaints` (permanent once published on Play Store)
- APK size: well under 1 MB (no custom code, R8 + resource shrinking, English-only resources, WebP icons)
- Falls back to an in-app WebView if no TWA-capable browser is installed
- Website ownership is proven by `client/public/.well-known/assetlinks.json` (served via a Netlify rewrite);
  without it the app shows a URL bar.

**Build** (JDK 17+ and Android SDK 36 required):
```bash
cd android
./gradlew assembleRelease   # app/build/outputs/apk/release/app-release.apk  (direct install / sharing)
./gradlew bundleRelease     # app/build/outputs/bundle/release/app-release.aab (Google Play upload)
```
Release signing reads `android/keystore.properties` (git-ignored) → keystore at `~/.android-keystores/dnh-lab-release.jks`.
**Back up the keystore and its password.** Losing it means the app can never be updated.

**Publishing on Google Play:** with Play App Signing, Google re-signs the app with its own key. Copy the
*App signing key certificate SHA-256* from Play Console → Setup → App integrity, add it as a second entry in
`sha256_cert_fingerprints` in `assetlinks.json`, and redeploy the website — otherwise the Play version shows a URL bar.

**New version:** bump `versionCode` (and `versionName`) in `android/app/build.gradle.kts` — only needed when the
wrapper itself changes (icon, name, URL); normal portal changes need no new APK.

## Notifications

- **In-app bell** (both roles) with unread badge, also shown in the browser tab title as `(3) …`.
  - Admins: notified of every new complaint.
  - Teachers: notified when the admin changes status / adds remarks.
  - Tapping a notification opens that complaint directly. Auto-deleted after 90 days.
- **Phone / desktop push** (Web Push, no SMS provider needed): user taps 🔔 → *Turn on alerts* once per device.
  Alerts arrive even when the portal is closed. Requires HTTPS in production.
  - Android (Chrome/Edge/Firefox) and desktop browsers: works directly.
  - iPhone/iPad (iOS 16.4+): only after *Share → Add to Home Screen* and opening the app from the home screen.
  - Logging out removes that device's subscription (important for shared lab PCs).
  - First-time activation can take several seconds on slow networks.

## Mobile

Installable as an app (PWA: *Add to Home Screen*). On phones: bottom navigation bar, tables become cards,
filters collapse behind a *Filters* button, dialogs become bottom sheets, 16px inputs (no iOS zoom), safe-area support for notched phones.

## Security

- JWT (HS256) on every API route; password change/reset and account disable revoke existing sessions immediately.
- Admin-issued passwords are temporary: the user must set their own (min 8 chars) before using the portal.
- Login rate limit (10 failed attempts / 15 min per IP + username); bcrypt cost 12.
- Teachers only see their own complaints; school is taken from the account, never from the request.
- Complaint photos are private (served only to the owner teacher and admins), checked by file signature, 5 MB max, random names.
- Helmet security headers + CSP, flat query parsing (blocks `?x[$ne]=` NoSQL injection), ObjectId validation, input length limits,
  CSV-injection-safe export, no stack traces leaked to clients.
- Records with history (schools, teachers, components) cannot be deleted — mark them inactive instead.

## API summary

```
POST  /api/auth/login        GET /api/auth/me        POST /api/auth/change-password
GET   /api/health            GET /api/dashboard      (admin: global, teacher: own)
GET   /api/notifications     GET /api/notifications/unread-count   PATCH /api/notifications/:id/read   POST /api/notifications/read-all
GET   /api/notifications/push-key   POST /api/notifications/subscribe   POST /api/notifications/unsubscribe
CRUD  /api/schools  (+ POST /api/schools/bulk)       CRUD /api/teachers        (admin)
GET   /api/components (POST/PUT/DELETE admin)
GET   /api/complaints?q&status&school&teacher&component&from&to&page&limit
GET   /api/complaints/export   (admin, CSV)          GET /api/complaints/:id   GET /api/complaints/:id/image
POST  /api/complaints          (teacher, multipart)  PATCH /api/complaints/:id/status (admin)
PUT   /api/complaints/:id/image (teacher, own, Pending)   DELETE /api/complaints/:id/image (teacher own+Pending, or admin)
```
