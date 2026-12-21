# FindIt Architecture Reference

Source architecture specification: `public/assets/aistudio/FindIt_System_Architecture_419592cc.pdf`

## System Shape

- **Frontend**: Existing React 19 + Vite + TypeScript SPA in `src/` (root `package.json`).
- **Backend**: Tenant-aware **modular monolith** in `backend/` built on Node.js, Express, TypeScript, and MongoDB (Mongoose).
- **Tenancy Model**: Shared MongoDB database and shared collections with mandatory `communityId` partition filtering enforced in repository layers for all tenant-owned data.

## Backend Foundation Layout

- `backend/src/config/` — Centralized, Zod-validated runtime configuration
- `backend/src/database/` — Mongoose connection manager (`mongo.ts`) and migration runner (`migrate.ts`)
- `backend/src/common/` — Shared `AppError` hierarchy, API response envelopes, Pino logger, and shared request context types
- `backend/src/middleware/` — Request ID propagation, HTTP request logging, 404 handler, centralized error handler
- `backend/src/routes/` — Central `/api/v1` router (`index.ts`) and health/readiness endpoints (`health.routes.ts`)
- `backend/src/app.ts` — Express application factory (`createApp`)
- `backend/src/server.ts` — Process bootstrap, DB connection, and graceful shutdown (`SIGINT`/`SIGTERM`)

## Future Module Convention

Business modules will live under `backend/src/modules/<module-name>/` and mount their routers in `backend/src/routes/index.ts`. Modules should include only the layers they require (routes, controller, service, repository, model, validation schemas, tests) and must enforce `communityId` scoping in tenant-aware repositories.
