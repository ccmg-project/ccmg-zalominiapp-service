# Edge Architecture

This service remains a single NestJS deployable. Extraction readiness is enforced at code boundaries, event contracts, and idempotent command edges without adding a broker, gateway, or database split.

## Module Boundary

- Cross-module imports must target `src/modules/<module>/public-api.ts`.
- Current legacy violations are baselined in `.dependency-cruiser-known-violations.json`.
- `npm run boundaries` fails new violations outside that baseline.

## Data Ownership

- Each module owns its Mongo schemas.
- Foreign schema imports are blocked by dependency-cruiser unless they are part of the current waiver baseline.
- New integration paths should use owner services, public APIs, or domain events.

## Event Edge

`ExamCompleted` is the pilot event between exam submission flows and `ranking`.

Flow:

1. `ExamService.submitExam` writes `exam_histories` and an `outbox` row in one Mongo transaction.
2. `CustomExamService.submit` writes the custom `exam_histories` row, removes the submitted custom exam, and writes an `outbox` row in one Mongo transaction.
3. `OutboxDispatcher` claims handler processing in `processed_events`.
4. `OnExamCompletedHandler` awards ranking points using ranking idempotency keys derived from the exam history id.
5. Failed handlers release their claim so the outbox event can retry.

## Idempotent Command Edge

Routes in `idempotency.requiredRoutes` require `Idempotency-Key`.
The default protected route is:

- `POST /v1/exams/:examId/submit`
- `POST /v1/custom-exams/submit`

Duplicate completed commands replay the original response. In-progress duplicates and reused keys with different payload hashes return `409`.

## Contract Edge

REST and Socket.IO public contracts are guarded by committed snapshots:

- `test/contract/__snapshots__/openapi.golden.json`
- `test/contract/socket-events.catalog.md`

Run `npm run test:contract` before changing public routes or socket event names.
