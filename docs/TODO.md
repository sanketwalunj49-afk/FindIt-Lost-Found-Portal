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

## Pending Business Modules (Deferred — Implement One by One on Request)

- [ ] User Profile, Notification Preferences & Privacy Controls
- [ ] Lost & Found Item Reporting + Media Upload / EXIF Stripping
- [ ] Search, Discovery & Rule-Based Matching Engine
- [ ] Ownership Claims, Private Verification & Return/Handover Tracking
- [ ] Masked In-App Messaging & Safety Controls
- [ ] Notifications & Alerts (In-App + Email Queue/Worker)
- [ ] Trust, Flagging, Admin Moderation & Drop-off Points
- [ ] Reporting, Analytics & Audit Logging
