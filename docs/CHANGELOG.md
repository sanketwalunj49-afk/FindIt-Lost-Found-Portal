# CHANGELOG

## 0.1.0 — Backend Foundation (2026-12-18)

- Added standalone `backend/` modular monolith foundation (Node.js ESM, TypeScript, Express 4, Mongoose 8, Zod, Pino, Helmet, CORS).
- Added centralized configuration validation (`backend/src/config/env.ts`) and `backend/.env.example`.
- Added MongoDB connection lifecycle and migration runner skeleton (`backend/src/database/mongo.ts`, `backend/src/database/migrate.ts`).
- Added shared error classes, response envelopes, structured logging with redaction, and HTTP middlewares (`requestId`, `requestLogger`, `notFound`, `errorHandler`).
- Added `/api/v1/health` (liveness) and `/api/v1/health/ready` (database readiness) endpoints.
- Added foundation tests (`backend/tests/foundation/*.test.ts`), `backend/README.md`, and project context documentation under `docs/`.
