# ARCHITECTURE DECISIONS

This file records foundational engineering decisions made during backend foundation setup, aligned with `public/assets/aistudio/FindIt_System_Architecture_419592cc.pdf` and `public/assets/aistudio/FindIt_PRD__1__37ba60dc.pdf`.

| ID | Decision | Rationale |
| --- | --- | --- |
| ADR-001 | Separate `backend/` TypeScript package (`Node.js` + `Express` + `ESM`) | Keeps backend dependencies, build, lint, and tests isolated from the existing root Vite/React frontend while sharing TypeScript conventions. |
| ADR-002 | Use `mongoose` for MongoDB access | Provides structured schema/index enforcement, connection pooling, and lifecycle hooks for the shared-schema multi-tenant (`communityId`) MongoDB architecture. |
| ADR-003 | Use `zod` for startup env validation (`src/config/env.ts`) | Fails fast on missing/invalid config (`MONGODB_URI`, `PORT`, `API_PREFIX`) and prevents scattered `process.env` reads across modules. |
| ADR-004 | Use `pino` with built-in field redaction | Produces structured JSON logs with `requestId` correlation and automatically redacts credentials and private verification fields. |
| ADR-005 | Standardize `/api/v1` prefix and `{ success, data \| error, meta: { requestId } }` envelope | Gives all future modules a predictable API contract, support-correlatable error IDs, and uniform 404/400/500 handling. |
| ADR-006 | Separate `createApp()` from `server.ts` and expose `/health` + `/health/ready` | Enables deterministic in-process `supertest` testing without opening sockets, and provides separate liveness vs MongoDB readiness probes. |
| ADR-007 | Use `vitest` + `supertest` for backend tests | Fast native TypeScript + ESM test execution with clean mocking and HTTP assertion support. |
| ADR-008 | Use Node `scrypt` + short-lived JWT access tokens + MongoDB-backed rotating refresh sessions | Satisfies NFR-SEC-02 and FR-AUTH-04..08 (salted adaptive hashing, <=30m access TTL, server-side logout, inactivity expiry, and refresh replay detection). |
| ADR-009 | Dedicated `allowed_domains` collection with unique `domain` index | Enforces atomic global uniqueness of allowed email domains across all private communities (`FR-ORG-02`). |
| ADR-010 | Dev-only token preview in `meta` when `EMAIL_TRANSPORT=dev` and `NODE_ENV !== 'production'` | Allows local verification and password reset flows end-to-end without SMTP while keeping production responses free of tokens. |
