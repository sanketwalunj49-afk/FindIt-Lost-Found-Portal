# FindIt — Production Deployment Guide

## Architecture Overview
- **Frontend**: React 19 + Vite + TypeScript SPA (`src/`, builds to `dist/`)
- **Backend**: Tenant-aware Node.js (ESM) + Express + TypeScript modular monolith (`backend/`, builds to `backend/dist/`)
- **Database**: MongoDB (`>= 6.0`, managed Atlas or self-hosted) with shared collections and mandatory `communityId` tenant isolation

## Environment Variables (`backend/.env`)
Configure all required secrets outside source control:
- `NODE_ENV=production`
- `PORT=4000`
- `API_PREFIX=/api/v1`
- `APP_URL=https://app.yourdomain.com`
- `CORS_ORIGINS=https://app.yourdomain.com`
- `MONGODB_URI=mongodb+srv://...`
- `MONGODB_DB_NAME=findit_prod`
- `JWT_ACCESS_SECRET=<random-64-char-secret>` (must NOT contain `change-in-production`)
- `COOKIE_SECURE=true`
- `EMAIL_TRANSPORT=smtp`
- `EMAIL_FROM=FindIt Portal <no-reply@yourdomain.com>`
- `SMTP_HOST=...`, `SMTP_PORT=587`, `SMTP_USER=...`, `SMTP_PASS=...`

## Deployment Steps

### 1. Database Migrations & Optional Pilot Seed
```bash
cd backend
npm ci
npm run db:migrate
# Optional for pilot/demo environments only:
npm run db:seed
```
Migrations applied in order:
1. `001_module1_identity_community_indexes`
2. `002_module2_user_profile_privacy_indexes`
3. `003_module3_items_media_dropoff_indexes`
4. `004_module4_final_claims_messaging_notifications_moderation_indexes`

### 2. Backend Build & Container Deployment
```bash
cd backend
docker build -t findit-backend:latest .
docker run -d -p 4000:4000 --env-file .env findit-backend:latest
```
Or run directly with Node.js:
```bash
cd backend
npm run build
npm start
```
Verify probes:
- Liveness: `GET /api/v1/health` -> `200`
- Readiness: `GET /api/v1/health/ready` -> `200` (confirms MongoDB connection)

### 3. Frontend Build & Static Hosting
```bash
npm ci
npm run build
```
Deploy `dist/` to any static host/CDN (Vercel, Netlify, Cloudflare Pages, S3+CloudFront, or Nginx) and proxy `/api/*` requests to your backend service over HTTPS/TLS 1.2+.

## Production Security Checklist
- [ ] HTTPS / TLS 1.2+ with HSTS enabled at edge/reverse proxy
- [ ] `JWT_ACCESS_SECRET` rotated and stored in a secrets manager
- [ ] `COOKIE_SECURE=true` and strict `CORS_ORIGINS` allowlist
- [ ] `EMAIL_TRANSPORT=smtp` configured with authenticated sending domain (SPF/DKIM/DMARC)
- [ ] MongoDB private network access, least-privilege DB user, automated daily backups (14-day retention)
- [ ] Redis backing for multi-instance rate limiting if scaling horizontally beyond 1 API node
- [ ] External object storage + CDN (S3/GCS) when scaling photo volume beyond pilot scale
