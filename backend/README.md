# FindIt Backend

## Overview

This directory contains the shared backend foundation for **FindIt — Lost & Found Portal**, structured as a tenant-aware modular monolith.

At this foundation stage, the backend provides:

- Centralized, schema-validated environment configuration
- Express HTTP application factory separated from process lifecycle startup/shutdown
- MongoDB connection management and idempotent migration runner skeleton
- Structured JSON logging with automatic redaction of sensitive fields
- Standardized API response envelopes and centralized error handling
- Request ID tracing, security headers (`helmet`), and origin-allowlisted CORS
- Liveness (`/api/v1/health`) and database readiness (`/api/v1/health/ready`) endpoints
- Automated foundation test suite (`vitest` + `supertest`)

All Phase 1 MVP business modules are implemented under `backend/src/modules/`:

- **Module 1**: `auth`, `communities`, `audit` (identity, auth, multi-tenant RBAC, audit logging)
- **Module 2**: `users` (profile, notification preferences, blocking, consent history, report history, data export, 30-day deletion requests)
- **Module 3**: `drop-off-points`, `items` (lost & found reporting, pure Node.js EXIF/GPS/XMP stripping, private detail isolation)
- **Module 4 (Final)**: `discovery` (geo-radius search, saved searches, rule-based matching), `claims` (verification, competing hold, handover tracking, desk return), `messaging` (masked threads, rate limiting, block checks, safety warnings), `notifications` (in-app + email respecting preferences, 90-day TTL), `moderation` (3-flag auto-hide, admin queue), `reporting` (KPIs, formula-safe CSV export, Super Admin platform metrics)

See `../docs/DEPLOYMENT.md` and `Dockerfile` for production build and deployment instructions.

## Technology Stack

- **Runtime**: Node.js (`>= 20`, ESM)
- **Language**: TypeScript (`5.8`)
- **Framework**: Express (`4.x`)
- **Database**: MongoDB via Mongoose (`8.x`)
- **Validation**: Zod (`3.x`)
- **Logging**: Pino (`9.x`)
- **Security Middleware**: Helmet, CORS
- **Testing**: Vitest + Supertest
- **Tooling**: `tsx`, ESLint, Prettier, TypeScript compiler (`tsc`)

## Directory Structure

```text
backend/
  src/
    common/
      errors/         # AppError hierarchy and standard HTTP error classes
      http/           # Standard API response envelope helpers (sendSuccess, sendError)
      logging/        # Pino logger initialization and sensitive-field redaction
      types/          # Shared API and RequestContext type contracts
    config/
      env.ts          # Zod-validated runtime configuration loader
    database/
      mongo.ts        # Mongoose connection lifecycle and status helpers
      migrate.ts      # Migration runner foundation (_migrations collection)
    middleware/
      request-id.ts   # X-Request-Id propagation/generation
      request-logger.ts # HTTP request lifecycle logging
      not-found.ts    # 404 handler using standard error envelope
      error-handler.ts# Centralized Express error handler
    routes/
      health.routes.ts# /health and /health/ready endpoints
      index.ts        # Central /api/v1 router registration
    app.ts            # createApp() Express factory (importable by tests)
    server.ts         # Process entrypoint with DB connect and graceful shutdown
  tests/
    foundation/       # Foundation unit and HTTP integration tests
  .env.example        # Local development environment variable template
  package.json
  tsconfig.json
  tsconfig.build.json
  eslint.config.js
  vitest.config.ts
  README.md
```

## Prerequisites

- **Node.js** `>= 20.0.0` and `npm`
- **MongoDB** instance reachable via `MONGODB_URI` (local `mongod` or MongoDB Atlas/Docker) for running the full server (`npm run dev` / `npm start`) and `npm run db:migrate`

## Installation

```bash
cd backend
npm install
```

## Configuration

Copy `.env.example` to `.env` inside `backend/` and update values for your local environment:

```bash
cp .env.example .env
```

Key environment variables:

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `NODE_ENV` | No | `development` | Runtime mode (`development`, `test`, `staging`, `production`) |
| `PORT` | No | `4000` | HTTP server port |
| `HOST` | No | `0.0.0.0` | HTTP bind host |
| `API_PREFIX` | No | `/api/v1` | Base path prefix for all API routes |
| `LOG_LEVEL` | No | `info` | Pino log level (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`) |
| `CORS_ORIGINS` | No | `http://localhost:3000` | Comma-separated allowed origins (or `*`) |
| `MONGODB_URI` | **Yes** | — | MongoDB connection string (`mongodb://...` or `mongodb+srv://...`) |
| `MONGODB_DB_NAME` | No | `findit_dev` | Target MongoDB database name |
| `MONGODB_MAX_POOL_SIZE` | No | `10` | Mongoose connection pool size |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | No | `5000` | MongoDB server selection timeout (ms) |
| `REQUEST_BODY_LIMIT` | No | `1mb` | JSON / URL-encoded body size limit |
| `SHUTDOWN_TIMEOUT_MS` | No | `10000` | Graceful shutdown timeout before forced exit (ms) |

Missing or invalid settings fail fast during startup with a `ConfigurationError`.

## Running Locally

Start the development server (with file watching):

```bash
npm run dev
```

Build and run the compiled production output:

```bash
npm run build
npm start
```

Verify the health endpoints once running:

- `GET http://localhost:4000/api/v1/health` — Liveness probe (`200 OK`)
- `GET http://localhost:4000/api/v1/health/ready` — Readiness probe (`200 OK` when MongoDB is connected, `503 Service Unavailable` otherwise)

## API Conventions

All responses follow a consistent JSON envelope with a correlated `requestId`:

- **Success**: `{ "success": true, "data": <payload>, "meta": { "requestId": "..." } }`
- **Error**: `{ "success": false, "error": { "code": "...", "message": "...", "details": ... }, "meta": { "requestId": "..." } }`

## Database

The foundation uses **Mongoose** (`src/database/mongo.ts`) with centralized connection pooling, credential redaction in logs, and graceful disconnect on `SIGINT`/`SIGTERM`.

To run registered database migrations and seed initial pilot communities and verified users:

```bash
npm run db:migrate
npm run db:seed
```

The seed script populates the 3 pilot communities (`Northridge University Campus`, `Vertex TechCorp Campus`, `Metro City Public Community`) and 4 verified accounts (password `FindItDemo123!`).

## Testing & Quality Commands

```bash
npm test              # Run foundation test suite once
npm run test:watch    # Run tests in watch mode
npm run typecheck     # Run TypeScript type checking (tsc --noEmit)
npm run lint          # Run ESLint across src/ and tests/
npm run format        # Format TypeScript files with Prettier
npm run format:check  # Check formatting without modifying files
npm run build         # Compile TypeScript to dist/
```

## Future Modules

Future domain modules should be placed under `src/modules/<module-name>/` following the modular monolith layout:

```text
src/modules/<module-name>/
  <module>.routes.ts
  <module>.controller.ts
  <module>.service.ts
  <module>.repository.ts
  <module>.model.ts
  <module>.schema.ts
```

Only create layers that a module genuinely needs. Every tenant-owned repository must require `communityId` in all queries and mutations. Register each module's router inside `src/routes/index.ts` under `apiRouter`.
