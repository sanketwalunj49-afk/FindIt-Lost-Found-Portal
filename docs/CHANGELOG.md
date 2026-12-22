# CHANGELOG

## 0.2.1 — Module 1 Production Hardening & PRD Parity Pass (2026-12-22)

- Enforced `trustScore` as admin-only across API responses (`toUserDTO`) and frontend (`UserPanelView`) per `FR-TRUST-04`.
- Hardened `auth` flows: dummy `scrypt` check on unknown emails, `REFRESH_TOKEN_REUSE_DETECTED` audit event, per-email hourly cap on `forgot-password`, community active check before consuming verification/reset tokens, `memberCount` sync on invited admin setup, `findUserByAnyEmail` + active membership uniqueness on secondary community joins, clickable email links, and graceful SMTP outage queuing (`emailQueued`).
- Hardened `communities` & `audit` flows: multi-community-isolated member suspension (global lock reserved for Super Admin via `POST /:communityId/members/:userId/lock`), member warning (`POST /:communityId/members/:userId/warn`), `LAST_ADMIN_ALERT` audit + Super Admin email, mandatory `reason` on role/status/policy/community-status mutations, `COMMUNITY_SUSPENDED`/`ARCHIVED`/`ACTIVATED` audit actions, `deviceClass` + `previousValue`/`newValue` in `AuditLogDTO`, `listAll(includeArchived)` for Super Admin, race-safe `replaceAllowedDomains`, and bounded memory pruning in `rate-limit.ts`.
- Upgraded frontend Module 1 UX: removed mock `INITIAL_COMMUNITIES` and mock `state.auditLogs` fallbacks, added `#/verify-email?token=` and `#/reset-password?token=` deep-link handling, preserved `returnToScreen` across 401 session expiry (`FR-AUTH-08`), added field-level errors + live email domain resolution + password policy checklist + 60s resend cooldown + change-email flow + `EMAIL_ALREADY_REGISTERED` shortcuts, added `Sign Out All Devices`, and added Super Admin community directory + member Warn/Lock controls.
- Redacted `devVerificationToken`, `devResetToken`, `devInviteToken`, and `newPassword` in Pino logger.

## 0.2.0 — Module 1: Identity, Authentication & Community Tenancy (2026-12-22)

- Implemented backend `communities`, `auth`, and `audit` modules (`Community`, `AllowedDomain`, `User`, `Membership`, `Session`, `AuthToken`, `AuditEvent`).
- Implemented scrypt password hashing, password policy validation, single-use email verification & resend throttling, login lockout (5 attempts / 15m), rotating refresh tokens with reuse detection, 30-minute inactivity timeout, server-side logout, and single-use password reset invalidating all sessions.
- Implemented Super Admin community onboarding with global domain uniqueness, community switching, secondary community email join, and tenant-scoped admin member & audit log endpoints.
- Added `authenticate`, `requireRole`, `requireCommunityAccess`, and `429 Retry-After` rate-limiting middleware.
- Added index sync migration `001_module1_identity_community_indexes` and idempotent `db:seed` CLI.
- Integrated frontend (`vite.config.ts` proxy, `src/api/*`, `FindItContext.tsx`, `LoginView.tsx`, `LandingView.tsx`, `AppShell.tsx`, `AdminDashboardView.tsx`, `ProfileSettingsView.tsx`) with real Module 1 APIs and removed passwordless login bypasses.

## 0.1.0 — Backend Foundation (2026-12-18)

- Added standalone `backend/` modular monolith foundation (Node.js ESM, TypeScript, Express 4, Mongoose 8, Zod, Pino, Helmet, CORS).
- Added centralized configuration validation (`backend/src/config/env.ts`) and `backend/.env.example`.
- Added MongoDB connection lifecycle and migration runner skeleton (`backend/src/database/mongo.ts`, `backend/src/database/migrate.ts`).
- Added shared error classes, response envelopes, structured logging with redaction, and HTTP middlewares (`requestId`, `requestLogger`, `notFound`, `errorHandler`).
- Added `/api/v1/health` (liveness) and `/api/v1/health/ready` (database readiness) endpoints.
- Added foundation tests (`backend/tests/foundation/*.test.ts`), `backend/README.md`, and project context documentation under `docs/`.
