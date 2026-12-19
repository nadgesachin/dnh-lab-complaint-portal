# CLAUDE.md

This file guides Claude Code (claude.ai/code) when working in this repository.

## What this is

**DNH ICT Lab Management & Monitoring System + Lab Complaint Portal** for government schools of
Dadra & Nagar Haveli and Daman & Diu (Samagra Shiksha). Two modules share one app, one API and one database:

1. **Lab complaints**: school teachers raise complaints about lab components (with an optional photo), the UT admin
   updates status/remarks; notifications in-app and via Web Push.
2. **ICT Lab monitoring**: per-school, per-academic-year data form (Sections A–H), Draft → Submitted → Approved/Returned
   workflow, inspections & repairs with evidence, dashboards, reports and Excel import/export in the department's
   8-sheet template.

Live: UI on Netlify (`dnh-lab-complaints.netlify.app`), API on Render free tier (`dnh-lab-complaints-api.onrender.com`),
DB on MongoDB Atlas. `README.md` has the full feature list, deployment options and API summary.

## Layout

```
client/   React 18 + Vite 4 SPA (plain JS/JSX, no TypeScript), react-router v6, axios, chart.js, lucide-react
  src/App.jsx          all routes + role guards (<RequireAuth>, <Only roles>)
  src/api/client.js    axios instance (JWT from localStorage, 401 → /login, slow-server banner, download helper)
  src/context/         Auth, Notification, Toast contexts
  src/components/      shared UI (Layout, Modal, ComplaintDetail, Pagination, csv/format helpers…)
  src/pages/teacher/   complaint flow for school users
  src/pages/admin/     complaint admin (dashboard, complaints, components)
  src/pages/ict/       ICT module pages (Dashboard, Schools, DataForm, Submissions, Inspections, Reports, Users, Masters, Audit)
  src/pages/cctv/      CCTV quote page
  src/ict/             ICT UI helpers (meta, chart, ui)
  src/styles.css       single global stylesheet (mobile-first: cards, bottom nav, bottom sheets)
  public/              PWA manifest, service worker (sw.js), icons, .well-known/assetlinks.json
  scripts/             post-build file generators for Netlify / Hostinger (.htaccess, redirects)
server/   Node + Express 4 + Mongoose 7 (CommonJS)
  src/index.js         entry: connect DB → run migrate.js → listen, graceful shutdown
  src/app.js           middleware (helmet CSP, CORS, compression, flat query parser), route mounting, error handler
  src/config/          env.js (validates env, exits on bad config), db.js
  src/middleware/      auth.js (protect / authOnly / allow(...roles)), upload.js (multer)
  src/models/          User, School, Block, Complaint, Component, Counter, Submission, Inspection, Notification, PushSubscription, Setting, AuditLog
  src/routes/          one router per /api/<resource>
  src/ict/             spec.js (enums + validation rules), scope.js (role data scope), importer/workbook (Excel), reports, analytics, audit
  src/storage.js       photo storage: Cloudinary (private) with GridFS fallback
  src/notify.js, push.js   in-app notifications + Web Push
  src/migrate.js       idempotent migrations run on every start
  src/seed.js          seed admin/components (+ --demo, --schools)
  scripts/             one-off admin scripts (create school users, import workbook, reset credentials…)
  test/                node:test + supertest (api.test.js, ict.test.js)
android/  Trusted Web Activity wrapper (Kotlin DSL Gradle) that opens the live PWA; package com.dnhlab.complaints
deploy/   nginx.conf, PM2 ecosystem.config.js, backup.sh
Dockerfile, docker-compose.yml, render.yaml, netlify.toml   deployment configs
```

## Commands

Run from the repo root (Node 20 recommended; MongoDB on `127.0.0.1:27017` for local dev):

```bash
npm run install:all     # npm install in server/ and client/
npm run seed            # dev seed: admin + components + demo school/teacher (admin/admin123, teacher1/teacher123)
npm run dev:server      # API with nodemon → http://localhost:5000
npm run dev:client      # Vite → http://localhost:5173 (proxies /api and /uploads to :5000)
npm test                # server tests (node --test test/*.test.js); each file uses its own *_test DB, dropped before/after
npm run build           # client production build → client/dist (served by the API if present)
```

Single test file: `cd server && node --test test/ict.test.js`.
Client builds for hosting: `npm run build:netlify` / `npm run build:hostinger` in `client/` with `VITE_API_URL` set.
Push keys: `npm run vapid --prefix server` (generate once, never rotate in prod).
Android: `cd android && ./gradlew assembleRelease` (JDK 17+, SDK 36).

There is no linter or formatter configured. CI (`.github/workflows/ci.yml`) runs the server tests against MongoDB 7 and builds the client on every push to `main` and on PRs.

## Configuration

Server reads `server/.env` (see `server/.env.example`). Required: `MONGO_URI` (or `MONGODB_URI`; `MONGO_URI` wins),
`JWT_SECRET` (≥32 random chars in production or the server refuses to start). Optional: `DB_NAME`, `CLIENT_ORIGIN`
(comma-separated, enables CORS), `TRUST_PROXY`, `UPLOAD_DIR`, `VAPID_*`, `CLOUDINARY_*`, `LOGIN_RATE_LIMIT`, `API_RATE_LIMIT` (requests/min/IP for all of `/api`, default 600; `/api/health` exempt, disabled in tests).
Client: `VITE_API_URL` (empty = same origin), `VITE_DEPT_LOGO`.
Never commit `server/.env` or print its secrets.
District values are `Diu`, `DAMAN`, `DNH` (department template; old data used `Daman`, fixed by `migrate.js`).
School status dropdown is `Active`/`Merged`; legacy `Closed` is still accepted (`SCHOOL_STATUSES` in `spec.js`).

## Roles and access (important)

Roles: `admin`, `operator` (district/block), `teacher` (one school), `viewer` (read-only), `auditor` (read-only + audit log).

- Every API route is behind `protect`; restrict with `allow('admin', ...)` in `app.js` or the router.
- **Data scope is always enforced on the server** via `server/src/ict/scope.js` (`schoolScope`, `scopedSchoolIds`,
  `canSeeSchool`). Any new query on schools/submissions/inspections/complaints must apply it.
- Teachers only ever see their own school/complaints; the school comes from `req.user`, never from the request body.
- Client-side guards in `App.jsx` (`<Only roles>`) are only UX; the server is the source of truth.

## Conventions

- **Server**: CommonJS, async route handlers, errors go to the central handler in `app.js` (it maps Multer, Mongoose
  Validation/Cast/duplicate-key errors to clean 4xx JSON). Responses are `{ message }` on error. No stack traces to clients.
- Validation and dropdown values for ICT data live in **one place**: `server/src/ict/spec.js`. API, Excel import and
  reports must all use it, so change rules there, not per route.
- Security habits already in the code; keep them: flat query parser (no `?x[$ne]=`), ObjectId validation, input length
  limits, file signature checks on uploads (5 MB, max 5 files), CSV-injection-safe exports, bcrypt cost 12,
  JWT invalidated on password change (`tokenVersion` claim `tv` + `passwordChangedAt`).
- Complaints: one teacher submission (`POST /api/complaints/batch`) can list many devices; each device is its own
  Complaint (own status/photo/remarks) sharing a `requestNo` (`REQ-YYYY-NNNNN`), with `problems[]` (tap-to-select
  symptoms from `client/src/components/devices.jsx`), `note`, `quantity`/`fixedQty` (partial repair). `GET /complaints/requests`
  groups them; teachers can reopen a Resolved device within 30 days. The old single `POST /api/complaints` stays for the Android app.
- Records with history (schools, users, components) are deactivated, not deleted.
- Changes to ICT data should be written to the audit log (`server/src/ict/audit.js`).
- `migrate.js` must stay idempotent (it runs on every boot).
- Dashboards/reports use **approved** data only; imports create Drafts and never overwrite Submitted/Approved.
- **Client**: function components + hooks, plain JSX, one global `styles.css` (no CSS framework). Office pages are
  lazy-loaded in `App.jsx`; keep teacher pages light (school users are on phones). Use `api` from `src/api/client.js`
  and `errMsg(e)` for user-facing errors. Icons from `lucide-react`.
- UI must keep working on mobile (tables become cards, 16px inputs) and on a slow, sleeping Render API.
- Tests use `node:test` + `supertest` with real MongoDB; add tests for new routes and especially for role/scope rules.

## Data import / export
Admin hub at `/data-tools` (client `pages/admin/DataTools.jsx`). Each module has `GET /api/<module>/export` (xlsx) and, where it makes sense,
`POST /api/<module>/import` using the same column headers (`server/src/ict/sheet.js`: `sendSheet`, `readSheet`, `xlsxUpload`). Imports upsert, never delete,
and are audited. User import returns one-time temporary passwords (never exported). ICT form data uses the 8-sheet template (`/api/reports/template*`, `/api/reports/import`).

## Security notes
Mongoose 9 (hooks are promise-style, no `next`; use `returnDocument` instead of `new`). Login: per IP+username rate limit, account lock after 10 wrong
passwords (`failedLogins`/`lockUntil`), constant-time-ish response for unknown users. Users' own passwords need letters + digits (`passwordError(p, { strong: true })`).
All `/api` responses are `Cache-Control: no-store`. Temporary-password users get 403 `MUST_CHANGE_PASSWORD` outside `/api/auth`.

## Deployment notes

- Pushing to `main` auto-deploys the API on Render (`render.yaml`, root `server/`). Netlify builds the client from `client/`.
- Render free tier sleeps; the client shows a "Connecting to server…" banner and uses a 90 s timeout.
- Alternative self-hosting: Docker (`docker compose up -d --build`) or PM2 (`deploy/ecosystem.config.js`) behind Nginx;
  the API then also serves `client/dist`.
- Android app needs no rebuild for normal web changes; only bump `versionCode` when the wrapper changes.
