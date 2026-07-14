# Implementation Plan: Backend Extraction-Readiness Refactor

**Branch**: `001-backend-extraction-readiness` | **Date**: 2026-07-05 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-backend-extraction-readiness/spec.md`

## Summary

Harden the `backend` NestJS modular monolith so future service extraction is a mechanical
move, per [SAD §3.1](../../q-broker-docs/en/architecture/sad.md). Five disciplines:
(1) enforce module boundaries, (2) repository-encapsulated data with single-owner
collections, (3) domain events + a transactional outbox, (4) idempotent commands +
correlation-id propagation, (5) a gateway-ready edge with frozen external contracts. The
work is **behavior-preserving** — no REST/Socket.IO contract change, no client change — and
introduces **no broker, gateway, or DB split** (all deferred to extraction time). The
first vertical slice replaces the existing **direct** `ExamService → RankingService.awardPoints()`
call with an `ExamCompleted` domain event delivered via the outbox.

## Technical Context

**Language/Version**: TypeScript (strict) on Node.js, NestJS 11.

**Primary Dependencies**: NestJS 11, Mongoose 9 / MongoDB, Socket.IO, `@nestjs/schedule`
(existing — used for the outbox poller), `@nestjs/swagger` (existing — contract snapshot),
Winston, Prometheus, `@nestjs/throttler`. **New:** `dependency-cruiser` (dev — boundary
gate), `nestjs-cls` (AsyncLocalStorage correlation propagation).

**Storage**: MongoDB (replica set — transactions already used by the `ranking` module).
New collections: `outbox`, `processed_events`, `idempotency_keys`.

**Testing**: Jest (unit + e2e), plus three new gate-level checks — boundary check
(`dependency-cruiser` in CI), a contract-snapshot regression test (OpenAPI + Socket.IO
event catalog golden file), and outbox-atomicity / idempotency integration tests.

**Target Platform**: Linux server (the `backend` service).

**Project Type**: Backend service — a single-deployable NestJS **modular monolith**
(one of three submodules). This plan touches only `backend`.

**Performance Goals**: No regression vs. current behavior. Point-award stays within the
draft's 500 ms budget (NFR); outbox poller dispatches pending events within its poll
interval (target ≤ 5 s p95 in-process); idempotency lookup adds negligible overhead.

**Constraints**: Behavior-preserving — external REST request/response shapes & status codes
and Socket.IO event names/payloads are frozen (FR-015, SC-003). No message broker, API
gateway product, or database-per-service split now (FR-019). MongoDB multi-document
transactions require a replica set (already satisfied).

**Scale/Scope**: 24 backend modules under `src/modules/`. Boundary + repository/ownership
rules apply repo-wide; the domain-event/outbox/idempotency machinery is built once in
`common/` and adopted first on the **Exam → ranking** slice, then rolled out.

_No NEEDS CLARIFICATION — all technical unknowns resolved in [research.md](./research.md)._

## Constitution Check

*GATE: must pass before Phase 0 and re-checked after Phase 1.*

| Principle | Assessment | Verdict |
|-----------|------------|---------|
| **I. Submodule Boundaries & Independence** | This feature *implements* the same philosophy at the intra-backend module level (public-interface-only calls, no deep imports). Reinforces, never violates. | ✅ Pass |
| **II. TypeScript Strictness & Runtime Validation** | All new code is `strict`; DTO/`class-validator` at the edge is preserved; event/outbox payloads validated. Mini-app ZMP exception is irrelevant (backend). | ✅ Pass |
| **III. Contract-First Integration** | The central constraint: external contracts are frozen and verified by a snapshot gate (FR-015/016, SC-003). Additive-only. | ✅ Pass |
| **IV. Test Discipline** | New behaviors (boundary gate, outbox atomicity, idempotency, contract snapshot) ship with tests; coverage must not regress (FR-018). | ✅ Pass |
| **V. Consistent Tooling & Quality Gates** | Adds the boundary check to the existing `npm` + ESLint + Jest merge gate; no lockfile/tooling divergence. | ✅ Pass |

**Initial gate: PASS.** Post-design re-check: **PASS** (design adds only in-process,
additive infrastructure; see Complexity Tracking).

## Key Decisions (digest — full rationale in research.md)

1. **Boundary gate:** `dependency-cruiser` rules forbid importing another module's
   internals; a module is reachable only via its **`public-api.ts`** barrel. ESLint
   `no-restricted-imports` gives editor-time feedback. Violations live in an explicit
   waiver allow-list.
2. **Domain events + outbox:** producers write the state change **and** an `outbox` doc in
   one `session.withTransaction` (pattern already used in `ranking`). A polling dispatcher
   (`@nestjs/schedule`) delivers pending events to an in-process handler registry behind a
   **broker-agnostic `EventRelay` port**; at-least-once, handlers idempotent, dedup via
   `processed_events` unique index.
3. **Idempotency:** `Idempotency-Key` header on state-changing commands, checked by an
   interceptor against an `idempotency_keys` collection (unique + TTL); required for
   designated critical commands.
4. **Correlation id:** `nestjs-cls` (AsyncLocalStorage) seeded from the existing
   `RequestIdMiddleware` id; injected into Winston logs and every outbox event's
   `correlationId`.
5. **Contract freeze:** golden snapshot of the generated OpenAPI JSON + a maintained
   Socket.IO event catalog; a Jest test fails on any diff.
6. **Pilot slice:** replace the direct `ExamService → RankingService.awardPoints()` call
   with `ExamCompleted` (outbox) → ranking handler (atomic point+tier per ADR-007),
   removing the `exams → ranking` deep import.

## Project Structure

### Documentation (this feature)

```text
specs/001-backend-extraction-readiness/
├── plan.md              # This file
├── research.md          # Phase 0 — decisions & rationale
├── data-model.md        # Phase 1 — outbox/processed/idempotency + ownership model
├── quickstart.md        # Phase 1 — how to validate each story end-to-end
├── contracts/           # Phase 1 — internal contracts (events, outbox, idempotency, boundary, snapshot)
└── tasks.md             # Phase 2 — created by /speckit-tasks (NOT here)
```

### Source Code (backend submodule)

```text
backend/src/
├── common/
│   ├── events/                 # NEW — domain-event base envelope, Outbox writer,
│   │                           #       dispatcher (schedule-driven), EventRelay port,
│   │                           #       in-process relay, handler registry, processed-events
│   ├── idempotency/            # NEW — Idempotency-Key interceptor + store
│   ├── cls/                    # NEW (or extend middleware/) — nestjs-cls seeding correlationId
│   ├── middleware/             # RequestIdMiddleware (exists) → feeds CLS
│   ├── filters/ interceptors/ response/ logger/ monitoring/ security/ storage/ jobs/ utils/  # existing
├── config/                     # existing typed config (+ outbox/idempotency config)
└── modules/<module>/
    ├── public-api.ts           # NEW — the only sanctioned import surface for other modules
    ├── events/                 # NEW — this module's domain-event definitions + handlers
    ├── <module>.controller.ts  service(s)/ repositories/ schemas/ dto/   # existing layering

backend/.dependency-cruiser.js  # NEW — boundary rules + waiver allow-list
backend/test/contract/          # NEW — OpenAPI + Socket.IO snapshot (golden) tests
```

**Structure Decision**: This is a single backend service (not multi-project). Shared
machinery lives in `backend/src/common/{events,idempotency,cls}`; each domain module gains
a `public-api.ts` and an `events/` folder. No module is relocated.

## Complexity Tracking

New infrastructure (outbox, dispatcher, CLS, idempotency, boundary gate) adds moving parts.
This is **justified and bounded**:

| Addition | Why needed | Why the simpler alternative is insufficient |
|----------|------------|---------------------------------------------|
| Transactional outbox + dispatcher | Atomic, at-least-once domain events that survive a crash; prerequisite for event-driven extraction (SAD §4.4/§4.5) | A plain in-process `EventEmitter` is not durable/atomic — events lost on crash between DB write and publish |
| `EventRelay` port (broker-agnostic) | Lets a real broker slot in later with zero producer change | Emitting directly to a specific broker/emitter couples producers to today's transport |
| `nestjs-cls` correlation propagation | Carry the existing request id into service calls, events, logs without threading params | Manual parameter threading is invasive and error-prone across 24 modules |
| Idempotency store | Safe retries → prerequisite for at-least-once delivery & future cross-service calls | Without it, retries double-apply effects (e.g., double points) |
| `dependency-cruiser` gate | Automated, enforceable boundary rule in CI | Convention-only boundaries erode silently; reviewers miss deep imports |

All additions are **in-process and additive** — no broker, gateway, or DB split now
(FR-019), so no distributed-systems cost is incurred at this stage.

## Phase Notes

- **Phase 0 → [research.md](./research.md):** tooling/design decisions with rationale &
  alternatives (boundary tool, outbox-on-Mongo, CLS, idempotency, contract snapshot).
- **Phase 1 → [data-model.md](./data-model.md), [contracts/](./contracts/),
  [quickstart.md](./quickstart.md):** collections & indexes, internal contracts, and
  runnable validation scenarios (incl. the Exam→ranking pilot).
- **Phase 2 (`/speckit-tasks`):** dependency-ordered tasks grouped by the five stories,
  starting with shared machinery + the pilot slice.
