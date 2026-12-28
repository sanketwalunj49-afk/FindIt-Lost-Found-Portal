# CHANGELOG

## 0.5.0 — Module 4 (Final): Discovery, Claims, Messaging, Notifications, Moderation, Reporting & Deployment (2026-12-26)

- Added `backend/src/modules/notifications/` (`notification.model.ts`, `notification.service.ts`, `notification.routes.ts`) mounted at `/api/v1/notifications` with unique `dedupeKey`, 90-day TTL index, and Module 2 `User.notificationPrefs` enforcement.
- Added `backend/src/modules/discovery/` (`discovery.model.ts`, `discovery.routes.ts`) mounted at `/api/v1/discovery` with Haversine geo-radius search (`1/5/10/25 km`), combinable filters, pagination, saved searches CRUD, and rule-based match suggestions with dismissal.
- Added `backend/src/modules/claims/` (`claim.model.ts`, `claim.routes.ts`) mounted at `/api/v1/claims` covering ownership submission (strict proof media checks, `maxOpenClaims`, single resubmission), auto-created masked threads, sensitive/public admin approval gate, atomic competing-claim `On Hold`, escalation to moderation queue, cancel guard on finalized claims, handover scheduling, mutual confirmation (`Awaiting Confirmation` → `Returned`), handover dispute, and admin desk-return.
- Added `backend/src/modules/messaging/` (`messaging.model.ts`, `messaging.routes.ts`) mounted at `/api/v1/messages` with participant/escalated-admin access control, `30 msgs / 10 min` rate limiting, bidirectional Module 2 block enforcement, phone/link safety warnings, and participant-scoped message reporting.
- Added `backend/src/modules/moderation/` (`moderation.model.ts`, `moderation.routes.ts`) mounted at `/api/v1/moderation` with tenant-verified item flagging, duplicate-flag prevention, 3-distinct-flag auto-hide to `Under Review`, age-sorted admin queue, and audited resolution notes.
- Added `backend/src/modules/reporting/` (`reporting.routes.ts`) mounted at `/api/v1/reports` with reconciled KPI summaries, formula-injection-safe CSV export excluding private details, and Super Admin cross-community platform metrics.
- Added migration `004_module4_final_claims_messaging_notifications_moderation_indexes`, redacted `uniqueIdentifierDesc` in Pino logs, created `backend/Dockerfile`, `docs/DEPLOYMENT.md`, `src/api/module4Api.ts`, and `backend/tests/module4/final-e2e.test.ts`.

## 0.4.0 — Module 3: Lost & Found Item Reporting, Media EXIF Stripping & Drop-off Points (2026-12-25)

- Added `backend/src/modules/drop-off-points/` mounted at `/api/v1/drop-off-points` (`FR-ORG-03`).
- Added `backend/src/modules/items/` (`media-sanitizer.ts`, `item-media.model.ts`, `item.model.ts`, `item.schema.ts`, `item.repository.ts`, `item.service.ts`, `item.controller.ts`, `item.routes.ts`) mounted at `/api/v1/items`.
- Implemented pure Node.js EXIF/GPS/XMP/COM/tEXt metadata stripping for JPEG, PNG, and WebP with magic-byte & 5 MB size validation, route-scoped 8 MB JSON body limit on `/items/media`, `nosniff` + `default-src 'none'` image headers, flagging, and moderator removal (`410 Gone`).
- Enforced `FR-LOST-01..04`, `FR-FOUND-01..05`, `FR-PRIV-01/02`, `FR-TRUST-01/03/05/06`, `NFR-REL-01` (idempotency keys), optimistic concurrency (`version`), active-claim deletion guard, PII masking warnings, and top-5 candidate matching.
- Added `GoneError` (`410`), redacted `dataUrl` in Pino logs, added migration `003_module3_items_media_dropoff_indexes`, and seeded pilot drop-off points in `seed.ts`.
- Added `src/api/itemsApi.ts` and upgraded `ReportItemView.tsx` with strict photo/date/sensitive validation and authenticated API submission.
- Added `backend/tests/module3/items-media-dropoff.test.ts` verifying EXIF stripping, media moderation, private detail isolation, duplicate/idempotency/concurrency guards, Module 2 history integration, and cross-tenant isolation.

## 0.3.0 — Module 2: User Profile, Notification Preferences & Privacy Controls (2026-12-24)

- Added `backend/src/modules/users/` (`users.schema.ts`, `users.repository.ts`, `users.service.ts`, `users.controller.ts`, `users.routes.ts`) mounted at `/api/v1/users`.
- Extended `User` schema and `toUserDTO` with `avatarDataUrl`/`avatarUrl`, `consentHistory`, `deletionRequestedAt`, `deletionScheduledFor`, and `deletionReason`; added migration `002_module2_user_profile_privacy_indexes`.
- Enforced PNG/JPEG/WebP avatar magic-byte & size validation, strict notification preference validation locking critical security emails on, strictly non-PII public identity projections (`FR-USER-02`), tenant-scoped community directory & reversible blocking (`FR-USER-05`), honest MongoDB-backed report history (`FR-USER-03`), audited JSON data export (`FR-USER-04`), and 30-day account deletion request/cancel with open-claim blocking (`FR-USER-04`).
- Redacted `avatarUrl`/`avatarDataUrl` in Pino logs.
- Created `src/api/usersApi.ts` and wired `FindItContext.tsx`, `ProfileSettingsView.tsx`, `AppShell.tsx`, and `UserPanelView.tsx` to live Module 2 backend APIs with canvas-based avatar resize/EXIF stripping.
- Added comprehensive integration tests in `backend/tests/module2/users-profile-privacy.test.ts`.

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
