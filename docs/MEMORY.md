# PROJECT MEMORY

## Current State

- **Backend foundation status**: Completed.
- **Module 1 (Identity, Authentication & Community Tenancy)**: Implemented, integrated across backend + frontend + MongoDB schemas, and verified via automated integration tests, typecheck, lint, and production builds.
- **Current implementation phase**: Phase 1 MVP — Module 1 complete; ready for Module 2 when requested.
- **Selected backend stack**: Node.js (ESM) + TypeScript + Express (`4.x`) + MongoDB / Mongoose (`8.x`) + Zod + Pino + JWT (`jsonwebtoken`) + `cookie-parser` + `nodemailer` + Vitest/Supertest.

## Completed

- Backend foundation (`config`, `database`, `common`, `middleware`, `routes`, `app`, `server`, `tests/foundation/`)
- **Module 1 — Identity, Auth & Community Tenancy**:
  - `backend/src/modules/communities/` — `Community`, `AllowedDomain`, Super Admin community onboarding & domain uniqueness, tenant-scoped member listing/status/role management, community settings & audit log read endpoints
  - `backend/src/modules/auth/` — `User`, `Membership`, `Session`, `AuthToken`; registration with domain allowlist, privacy consent, honeypot check, scrypt password hashing, single-use email verification & resend throttling, login with 5-attempt lockout, rotating refresh tokens with reuse detection, 30-minute inactivity expiry, server-side logout revocation, password reset invalidating all sessions, community switching & secondary community join
  - `backend/src/modules/audit/` — append-only `AuditEvent` persistence for auth, consent, community, and role events
  - `backend/src/middleware/auth.ts` & `backend/src/middleware/rate-limit.ts` — reusable `authenticate`, `requireRole`, `requireCommunityAccess`, and `429 Retry-After` rate limiting
  - `backend/src/database/migrate.ts` & `backend/src/database/seed.ts` — Module 1 index sync migration and idempotent seed script (`npm run db:seed`)
  - Frontend integration (`vite.config.ts` `/api` proxy, `src/api/*`, `src/context/FindItContext.tsx`, `LoginView.tsx`, `LandingView.tsx`, `AppShell.tsx`, `AdminDashboardView.tsx`, `ProfileSettingsView.tsx`)

## In Progress

- None for Module 1.

## Important Decisions

- **Salted `scrypt` (`node:crypto`) + `jsonwebtoken` + MongoDB `Session` store**: Short-lived access JWTs (default 15m, max 30m) paired with rotating opaque refresh tokens in `HttpOnly` cookies (`findit_refresh`) and server-side `lastActivityAt` inactivity tracking (30m).
- **Global `allowed_domains` collection**: Enforces atomic database-level uniqueness of email domains across communities (`FR-ORG-02`).
- **Dev Email Transport**: When `EMAIL_TRANSPORT=dev` and `NODE_ENV !== 'production'`, `EmailService` captures outbound emails in memory and exposes preview tokens in `meta` for local verification/reset testing; disabled in `production`.

## Important Constraints

- **Tenant Isolation**: Every tenant-owned repository query/mutation must require `communityId` (`assertCommunityId` / `withCommunityScope`) and pass `requireCommunityAccess`.
- **Privacy & Logging**: Never return `passwordHash` or expose another user's email/phone in non-admin endpoints; Pino redaction masks secrets/tokens/private proof fields.
- **Deferred Modules**: Modules 2–9 remain deferred on the backend; frontend views for those modules retain initial client state until their respective backend modules are built.

## Known Issues

- **No system MongoDB service installed locally**: Integration tests run against `mongodb-memory-server` (MongoDB `6.0.15` cached locally). To run the live Express server (`npm run dev`) + Vite frontend (`npm run dev`) together, point `backend/.env` `MONGODB_URI` to a running MongoDB instance and run `npm run db:migrate && npm run db:seed`.

## Next Actions

- Proceed to **Module 2 (User Profile, Notification Preferences & Privacy Controls)** or the next requested business module.

## Important Files

- `backend/src/modules/auth/*` — Auth models, schemas, repository, service, controller, routes
- `backend/src/modules/communities/*` — Community & allowed-domain models, repository, service, controller, routes
- `backend/src/modules/audit/*` — Append-only audit event model & repository
- `backend/src/middleware/auth.ts` — Shared JWT + DB session + RBAC + tenant access middleware
- `backend/src/database/seed.ts` — Idempotent seed script for pilot communities and users
- `src/api/client.ts`, `src/api/authApi.ts`, `src/api/communitiesApi.ts` — Frontend API integration layer
