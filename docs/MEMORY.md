# PROJECT MEMORY

## Current State

- **Backend foundation status**: Completed.
- **Module 1 (Identity, Authentication & Community Tenancy)**: Implemented, hardened, integrated, and verified.
- **Module 2 (User Profile, Notification Preferences & Privacy Controls)**: Implemented, integrated, and verified.
- **Module 3 (Lost & Found Item Reporting + Media EXIF Stripping + Drop-off Points)**: Implemented, integrated, and verified.
- **Module 4 — Final (Discovery/Matching, Claims/Handover, Masked Messaging, Notifications, Moderation, Reporting & Deployment)**: Implemented, hardened, and verified.
- **Current implementation phase**: **Phase 1 MVP Complete (Modules 1–4)**. Ready for production deployment (see `docs/DEPLOYMENT.md` and `backend/Dockerfile`).
- **Selected backend stack**: Node.js (ESM) + TypeScript + Express (`4.x`) + MongoDB / Mongoose (`8.x`) + Zod + Pino + JWT (`jsonwebtoken`) + `cookie-parser` + `nodemailer` + Vitest/Supertest.

## Completed

- Backend foundation (`config`, `database`, `common`, `middleware`, `routes`, `app`, `server`, `tests/foundation/`)
- **Module 1 — Identity, Auth & Community Tenancy**:
  - `backend/src/modules/communities/` — `Community`, `AllowedDomain`, Super Admin community onboarding & domain uniqueness, tenant-scoped member listing/status/role management, community settings & audit log read endpoints
  - `backend/src/modules/auth/` — `User`, `Membership`, `Session`, `AuthToken`; registration with domain allowlist, privacy consent, honeypot check, scrypt password hashing, single-use email verification & resend throttling, login with 5-attempt lockout, rotating refresh tokens with reuse detection, 30-minute inactivity expiry, server-side logout revocation, password reset invalidating all sessions, community switching & secondary community join
  - `backend/src/modules/audit/` — append-only `AuditEvent` persistence for auth, consent, community, and role events
  - `backend/src/middleware/auth.ts` & `backend/src/middleware/rate-limit.ts` — reusable `authenticate`, `requireRole`, `requireCommunityAccess`, and `429 Retry-After` rate limiting
  - `backend/src/modules/users/` — **Module 2**: `users.schema`, `users.repository`, `users.service`, `users.controller`, `users.routes`; profile/avatar editing (PNG/JPEG/WebP magic-byte check), notification prefs (strict, security emails locked on), consent history & updates, strictly non-PII public identity & tenant directory, reversible messaging block list, honest DB-backed report history, audited JSON data export, and 30-day account deletion request/cancel with active-claim guard
  - `backend/src/modules/drop-off-points/` — **Module 3**: tenant-scoped official drop-off desk CRUD (`FR-ORG-03`)
  - `backend/src/modules/items/` — **Module 3**: `media-sanitizer.ts` (pure Node.js JPEG/PNG/WebP EXIF/GPS/XMP stripping + PII masking + ~100 m coord rounding), `ItemMedia`, `Item` (`privateIdentifyingDetail` `select: false`, `version` concurrency, `idempotencyKey`, `renewCount`), daily post rate limit (3/day for accounts <24h), duplicate detection, top-5 candidate matching, custody confirmation, active-claim deletion guard
  - `backend/src/modules/notifications/`, `discovery/`, `claims/`, `messaging/`, `moderation/`, `reporting/` — **Module 4 (Final)**: notification service honoring Module 2 prefs (90-day TTL, dedupeKey), geo-radius Haversine search & saved searches, ownership claims & mutual handover tracking, masked chat (30 msgs/10 min, block checks, phone/link warnings), 3-flag auto-hide moderation queue, and KPI/CSV/Super Admin platform reporting
  - `backend/src/database/migrate.ts` & `backend/src/database/seed.ts` — Migrations `001`–`004` and idempotent seed script incl. pilot drop-off points (`npm run db:seed`)
  - Deployment: `backend/Dockerfile`, `docs/DEPLOYMENT.md`
  - Frontend integration (`vite.config.ts` `/api` proxy, `src/api/*` incl. `usersApi.ts`, `itemsApi.ts`, `module4Api.ts`, `FindItContext.tsx`, `LoginView.tsx`, `LandingView.tsx`, `AppShell.tsx`, `AdminDashboardView.tsx`, `ProfileSettingsView.tsx`, `ReportItemView.tsx`, `UserPanelView.tsx`)

## In Progress

- None. All 4 MVP modules are complete.

## Important Decisions

- **Salted `scrypt` (`node:crypto`) + `jsonwebtoken` + MongoDB `Session` store**: Short-lived access JWTs (default 15m, max 30m) paired with rotating opaque refresh tokens in `HttpOnly` cookies (`findit_refresh`) and server-side `lastActivityAt` inactivity tracking (30m).
- **Global `allowed_domains` collection**: Enforces atomic database-level uniqueness of email domains across communities (`FR-ORG-02`).
- **Dev Email Transport**: When `EMAIL_TRANSPORT=dev` and `NODE_ENV !== 'production'`, `EmailService` captures outbound emails in memory and exposes preview tokens in `meta` for local verification/reset testing; disabled in `production`.

## Important Constraints

- **Tenant Isolation**: Every tenant-owned repository query/mutation must require `communityId` (`assertCommunityId` / `withCommunityScope`) and pass `requireCommunityAccess`.
- **Privacy & Logging**: Never return `passwordHash` or expose another user's email/phone in non-admin endpoints; Pino redaction masks secrets/tokens/private proof fields.
- **Full Authentication Restored**: Both frontend (`App.tsx`, `FindItContext.tsx`, `ProfileSettingsView.tsx`, `LoginView.tsx`) and backend enforce real JWT + `HttpOnly` refresh-cookie authentication, RBAC, and tenant isolation. Unauthenticated visitors land on `#/landing` or `#/login`, and `401` expiry saves `returnToScreen` and redirects to `#/login`.

## Known Issues

- **No system MongoDB service installed locally**: Integration tests run against `mongodb-memory-server` (MongoDB `6.0.15` cached locally). To run the live Express server (`npm run dev`) + Vite frontend (`npm run dev`) together, point `backend/.env` `MONGODB_URI` to a running MongoDB instance and run `npm run db:migrate && npm run db:seed`.

## Next Actions

- None — **Module 4 is the final module**. Ready for production deployment per `docs/DEPLOYMENT.md` or future Phase 2/3 enhancements if requested.

## Important Files

- `backend/src/modules/auth/*` — Auth models, schemas, repository, service, controller, routes
- `backend/src/modules/communities/*` — Community & allowed-domain models, repository, service, controller, routes
- `backend/src/modules/audit/*` — Append-only audit event model & repository
- `backend/src/middleware/auth.ts` — Shared JWT + DB session + RBAC + tenant access middleware
- `backend/src/database/seed.ts` — Idempotent seed script for pilot communities and users
- `src/api/client.ts`, `src/api/authApi.ts`, `src/api/communitiesApi.ts` — Frontend API integration layer
