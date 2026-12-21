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

## Pending Business Modules (Deferred — Implement One by One on Request)

- [ ] Identity, Authentication & Community Tenancy (`auth`, `communities`, `memberships`, `allowed_domains`)
- [ ] User Profile, Notification Preferences & Privacy Controls
- [ ] Lost & Found Item Reporting + Media Upload / EXIF Stripping
- [ ] Search, Discovery & Rule-Based Matching Engine
- [ ] Ownership Claims, Private Verification & Return/Handover Tracking
- [ ] Masked In-App Messaging & Safety Controls
- [ ] Notifications & Alerts (In-App + Email Queue/Worker)
- [ ] Trust, Flagging, Admin Moderation & Drop-off Points
- [ ] Reporting, Analytics & Audit Logging
