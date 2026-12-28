# PROJECT TODO

## Backend Foundation (Completed)

- [x] Initialize `backend/` TypeScript + Express + Mongoose workspace
- [x] Implement centralized Zod-validated environment configuration and `.env.example`
- [x] Implement Pino structured logging with sensitive-field redaction
- [x] Implement `AppError` hierarchy, response envelope helpers, and centralized error middleware
- [x] Implement MongoDB connection lifecycle and migration runner skeleton
- [x] Implement `/api/v1/health` and `/api/v1/health/ready` endpoints
- [x] Implement foundation test suite (`vitest` + `supertest`) and verify build/lint/typecheck
- [x] Document backend setup in `backend/README.md` and update `docs/`

## Module 1 — Identity, Authentication & Community Tenancy (Completed)

- [x] `Community`, `AllowedDomain`, `User`, `Membership`, `Session`, `AuthToken`, `AuditEvent` schemas & indexes
- [x] Registration with domain allowlist, password policy (`scrypt`), consent recording, honeypot protection, and single-use email verification + resend throttling
- [x] Login, 5-attempt lockout, rotating refresh tokens (`HttpOnly` cookie + reuse detection), 30-min inactivity expiry, server-side logout, and single-use password reset
- [x] Multi-community switching, secondary community join verification, Super Admin community onboarding, and tenant-scoped admin member/audit endpoints
- [x] Auth & tenant isolation middleware (`authenticate`, `requireRole`, `requireCommunityAccess`, rate limiter)
- [x] Database index migration (`001_module1_identity_community_indexes`) and idempotent seed script (`db:seed`)
- [x] Frontend API client + integration across `FindItContext`, `LoginView`, `LandingView`, `AppShell`, `AdminDashboardView`, `ProfileSettingsView`
- [x] Module 1 integration tests against MongoDB (`auth-registration`, `auth-sessions`, `communities-tenancy`)

## Module 2 — User Profile, Notification Preferences & Privacy Controls (Completed)

- [x] Extended `User` schema with `avatarDataUrl`, `consentHistory`, `deletionRequestedAt`, `deletionScheduledFor`, `deletionReason` + migration `002_module2_user_profile_privacy_indexes`
- [x] Profile editing (`displayName` 2–50 chars, `titleOrUnit`, validated PNG/JPEG/WebP avatar upload with magic-byte check & removal)
- [x] Notification preferences persistence (`PATCH /api/v1/users/me/preferences`, strict schema locking critical security emails on)
- [x] Consent history & re-consent recording (`GET`/`POST /api/v1/users/me/consent`)
- [x] Public non-PII identity endpoints (`GET /api/v1/users/:userId/public`, `GET /api/v1/users/community-members`) enforcing tenant isolation
- [x] Reversible messaging block list (`GET`/`POST /api/v1/users/me/blocked`, `DELETE /api/v1/users/me/blocked/:targetUserId`)
- [x] Tenant-scoped personal report history (`GET /api/v1/users/me/history`), audited JSON data export (`GET /api/v1/users/me/export`), and 30-day account deletion request/cancel with active-claim guard
- [x] Frontend `src/api/usersApi.ts`, `FindItContext.tsx` real API wiring, `ProfileSettingsView.tsx` full UI (EXIF-stripped avatar upload, directory search/block, history, export, deletion, consent history), avatar rendering in `AppShell.tsx` and `UserPanelView.tsx`
- [x] Module 2 integration tests (`backend/tests/module2/users-profile-privacy.test.ts`)

## Module 3 — Lost & Found Item Reporting + Media Upload / EXIF Stripping (Completed)

- [x] `DropOffPoint`, `Item`, and `ItemMedia` schemas, compound tenant indexes, and migration `003_module3_items_media_dropoff_indexes` + pilot drop-off seeding
- [x] Pure Node.js server-side image validation (JPEG/PNG/WebP magic bytes, ≤ 5 MB) and EXIF/GPS/XMP/COM metadata stripping (`media-sanitizer.ts`)
- [x] Media upload/serve/flag/admin-remove endpoints (`/api/v1/items/media*`) with route-scoped 8 MB body limit and `nosniff`/`CSP` headers
- [x] Lost & Found reporting API (`/api/v1/items*`): future-date rejection, found-item photo/storage/private-detail enforcement, sensitive-category acknowledgement, PII masking warnings, ~100 m coordinate rounding, idempotency key (`NFR-REL-01`), duplicate detection (`FR-TRUST-03`), daily rate limits (`FR-TRUST-01/06`), optimistic concurrency (`version`), one-time renewal (`FR-LOST-04`), drop-off custody confirmation (`FR-FOUND-05`), active-claim deletion guard, and top-5 candidate matching (`FR-LOST-03`)
- [x] Strict `privateIdentifyingDetail` isolation (`select: false`, owner/admin-only projection) and full `communityId` tenancy enforcement
- [x] Drop-off point management API (`/api/v1/drop-off-points*`)
- [x] Frontend `src/api/itemsApi.ts` and `ReportItemView.tsx` validation/API wiring
- [x] Module 3 integration & EXIF unit tests (`backend/tests/module3/items-media-dropoff.test.ts`)

## Module 4 (Final) — Search/Discovery, Claims/Handover, Masked Messaging, Notifications, Moderation & Reporting (Completed)

- [x] `SavedSearch` & `DismissedMatch` schemas + `/api/v1/discovery` (`GET /search` with combinable filters, Haversine `lat`/`lng`/`radiusKm` in `[1,5,10,25]`, 20/page pagination; `GET/POST/DELETE /saved-searches`; `GET /matches`; `POST /matches/dismiss`)
- [x] `Claim` schema (`answerToQuestion`/`uniqueIdentifierDesc` `select: false`) + `/api/v1/claims` (submit with `maxOpenClaims` & 1-time resubmission, auto-create masked thread, sensitive/public admin-approval gate, atomic competing `On Hold`, escalation to moderation queue, cancel guard, schedule handover, mutual handover confirmation -> `Returned`, dispute -> `Under Review`, admin desk-return)
- [x] `MessageThread` & `ChatMessage` schemas + `/api/v1/messages` (participant/escalated-admin access control, 30 msgs/10 min rate limit, bidirectional Module 2 block enforcement, phone/link safety warnings, participant-scoped message reporting)
- [x] `Notification` schema (90-day TTL, unique `dedupeKey`) + `NotificationService` honoring Module 2 `User.notificationPrefs` + `/api/v1/notifications` (`GET /`, `PATCH /:id/read`, `POST /read-all`)
- [x] `ModerationCase` schema (unique reporter+target) + `/api/v1/moderation` (tenant-verified flagging, 3-distinct-flag auto-hide to `Under Review`, admin queue sorted by age, resolution with mandatory note & audit trail)
- [x] `/api/v1/reports` (admin reconciled KPI summary with date range, formula-injection-safe CSV export excluding private details, Super Admin cross-community platform metrics)
- [x] Migration `004_module4_final_claims_messaging_notifications_moderation_indexes`
- [x] Production `backend/Dockerfile`, `docs/DEPLOYMENT.md`, and frontend `src/api/module4Api.ts`
- [x] Full end-to-end integration test suite (`backend/tests/module4/final-e2e.test.ts`) across Modules 1–4

## Deferred Post-MVP Enhancements (PRD Phase 2 / 3)

- [ ] External ML/semantic matching service (Python)
- [ ] OTP / 2FA / SSO enterprise identity providers
- [ ] Web Push notifications & background worker queue (Redis/BullMQ)
- [ ] Distributed Redis rate limiting & S3/GCS + CDN media storage
- [ ] Billing, subscriptions & advertising tiers
