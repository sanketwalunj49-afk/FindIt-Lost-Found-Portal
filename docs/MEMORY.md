# PROJECT MEMORY

## Current State

- **Backend foundation status**: Implemented and verified (offline/unit + HTTP foundation tests, typecheck, lint, and production build pass; live MongoDB connection not verified locally because no MongoDB server is installed/running on this host).
- **Current implementation phase**: Phase 1 MVP — Backend Foundation complete; ready for individual business module implementation.
- **Selected backend stack**: Node.js (ESM) + TypeScript + Express (`4.x`) + MongoDB / Mongoose (`8.x`) + Zod + Pino + Vitest/Supertest, located in `backend/` as an independent package alongside the existing Vite/React frontend.

## Completed

- `backend/` project initialization (`package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `eslint.config.js`, `.prettierrc`, `vitest.config.ts`, `.env.example`)
- Centralized Zod-validated runtime configuration (`backend/src/config/env.ts`)
- Structured Pino logging with sensitive-field redaction (`backend/src/common/logging/logger.ts`)
- Shared `AppError` hierarchy and API response envelope helpers (`backend/src/common/errors/app-error.ts`, `backend/src/common/http/response.ts`, `backend/src/common/types/api.ts`)
- Request ID correlation, request logging, 404 handler, and centralized error middleware (`backend/src/middleware/*`)
- MongoDB/Mongoose connection manager and idempotent migration runner skeleton (`backend/src/database/mongo.ts`, `backend/src/database/migrate.ts`)
- Express app factory (`backend/src/app.ts`), process bootstrap with graceful shutdown (`backend/src/server.ts`), and `/api/v1/health` + `/api/v1/health/ready` endpoints (`backend/src/routes/*`)
- Foundation test suite (`backend/tests/foundation/*.test.ts`) and `backend/README.md`

## In Progress

- None for the foundation phase.

## Important Decisions

- **TypeScript + Node.js ESM (`NodeNext`)**: Matches the frontend's TypeScript language choice and enforces type safety across config, error contracts, and future tenant-scoped repositories.
- **Mongoose ODM**: Selected for MongoDB schema/index management, connection pooling, and lifecycle events under the shared-database/shared-schema `communityId` tenancy model.
- **API Prefix & Envelope**: Mounted under `/api/v1` (configurable via `API_PREFIX`) with consistent `{ success, data | error, meta: { requestId } }` responses.
- **App/Server Separation**: `createApp()` in `src/app.ts` does not connect to MongoDB or bind a port, keeping HTTP tests deterministic without mocking a server socket.

## Important Constraints

- **Tenant Isolation**: Every tenant-owned collection and repository query/mutation in future modules must require and filter by `communityId`; never trust client-supplied tenant IDs without membership/role validation.
- **Privacy & Logging**: Never log passwords, tokens, `privateIdentifyingDetail`, `answerToQuestion`, or personal contact details; Pino redaction is enabled at the logger root.
- **Scope Boundary**: No business modules, domain schemas, or feature APIs exist yet. Do not modify the frontend unless required for integration.

## Known Issues

- **No local MongoDB instance**: `mongod` / Docker is not installed on the local machine, so live MongoDB connectivity (`npm run dev`, `npm run db:migrate`, and a `200` `/api/v1/health/ready` against a real `mongod`) could not be executed locally and must be verified against a running local or Atlas MongoDB instance.

## Next Actions

- Begin individual module implementation only when explicitly requested by the user.
- Recommended first module: **Identity, Auth & Community Tenancy** (`auth` + `communities` foundation), because all subsequent domain modules depend on authenticated `RequestContext` (`userId`, `communityId`, `role`).

## Important Files

- `backend/src/config/env.ts` — Centralized environment schema validation
- `backend/src/database/mongo.ts` — MongoDB connection pool and readiness helpers
- `backend/src/database/migrate.ts` — Idempotent migration runner skeleton
- `backend/src/common/errors/app-error.ts` — Operational error classes
- `backend/src/common/http/response.ts` — Standard success/error response envelopes
- `backend/src/common/logging/logger.ts` — Structured logger with field redaction
- `backend/src/middleware/error-handler.ts` — Centralized HTTP error handler
- `backend/src/routes/index.ts` — Central `/api/v1` router registration
- `backend/src/app.ts` — Express application factory
- `backend/src/server.ts` — Server startup and graceful shutdown entrypoint
- `backend/README.md` — Backend setup, configuration, and command reference
