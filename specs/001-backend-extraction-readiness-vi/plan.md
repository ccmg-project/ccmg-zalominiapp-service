# Implementation Plan: Backend Extraction-Readiness Refactor

**Branch**: `001-backend-extraction-readiness` | **Date**: 2026-07-05 |
**Spec**: [spec.md](./spec.md)

**Input**: Feature specification từ `specs/001-backend-extraction-readiness/spec.md`

## Summary

Harden NestJS modular monolith trong `backend` để service extraction trong tương lai là
một thao tác cơ học, theo [SAD §3.1](../../q-broker-docs/en/architecture/sad.md). Năm
discipline: (1) enforce module boundaries, (2) repository-encapsulated data với
single-owner collections, (3) domain events + transactional outbox, (4) idempotent
commands + correlation-id propagation, (5) gateway-ready edge với frozen external
contracts. Công việc này **behavior-preserving** - không đổi REST/Socket.IO contract,
không client change - và **không đưa vào broker, gateway, hoặc DB split** (tất cả defer
tới extraction time). Vertical slice đầu tiên thay direct call hiện có
`ExamService -> RankingService.awardPoints()` bằng domain event `ExamCompleted` được
deliver qua outbox.

## Technical Context

**Language/Version**: TypeScript (strict) trên Node.js, NestJS 11.

**Primary Dependencies**: NestJS 11, Mongoose 9 / MongoDB, Socket.IO, `@nestjs/schedule`
(hiện có - dùng cho outbox poller), `@nestjs/swagger` (hiện có - contract snapshot),
Winston, Prometheus, `@nestjs/throttler`. **New:** `dependency-cruiser` (dev - boundary
gate), `nestjs-cls` (AsyncLocalStorage correlation propagation).

**Storage**: MongoDB (replica set - transactions đã dùng bởi module `ranking`). New
collections: `outbox`, `processed_events`, `idempotency_keys`.

**Testing**: Jest (unit + e2e), cộng thêm ba gate-level checks mới - boundary check
(`dependency-cruiser` trong CI), contract-snapshot regression test (OpenAPI + Socket.IO
event catalog golden file), và outbox-atomicity / idempotency integration tests.

**Target Platform**: Linux server (`backend` service).

**Project Type**: Backend service - NestJS **modular monolith** single-deployable (một
trong ba submodules). Plan này chỉ chạm `backend`.

**Performance Goals**: Không regression so với behavior hiện tại. Point-award vẫn trong
budget draft 500 ms (NFR); outbox poller dispatch pending events trong poll interval
(target <= 5 s p95 in-process); idempotency lookup overhead negligible.

**Constraints**: Behavior-preserving - external REST request/response shapes & status codes
và Socket.IO event names/payloads được freeze (FR-015, SC-003). Không message broker, API
gateway product, hoặc database-per-service split lúc này (FR-019). MongoDB multi-document
transactions require replica set (đã satisfied).

**Scale/Scope**: 24 backend modules dưới `src/modules/`. Boundary + repository/ownership
rules apply repo-wide; domain-event/outbox/idempotency machinery build một lần trong
`common/` và adopt đầu tiên trên slice **Exam -> ranking**, rồi rollout.

_Không còn NEEDS CLARIFICATION - mọi technical unknowns đã resolve trong
[research.md](./research.md)._

## Constitution Check

*GATE: phải pass trước Phase 0 và re-check sau Phase 1.*

| Principle | Assessment | Verdict |
|-----------|------------|---------|
| **I. Submodule Boundaries & Independence** | Feature này *implement* cùng philosophy ở intra-backend module level (public-interface-only calls, no deep imports). Reinforces, never violates. | Pass |
| **II. TypeScript Strictness & Runtime Validation** | Toàn bộ code mới là `strict`; DTO/`class-validator` ở edge được preserve; event/outbox payloads validated. Mini-app ZMP exception không liên quan (backend). | Pass |
| **III. Contract-First Integration** | Constraint trung tâm: external contracts frozen và verified bằng snapshot gate (FR-015/016, SC-003). Additive-only. | Pass |
| **IV. Test Discipline** | Behaviors mới (boundary gate, outbox atomicity, idempotency, contract snapshot) ship với tests; coverage không được regress (FR-018). | Pass |
| **V. Consistent Tooling & Quality Gates** | Thêm boundary check vào merge gate `npm` + ESLint + Jest hiện có; không lockfile/tooling divergence. | Pass |

**Initial gate: PASS.** Post-design re-check: **PASS** (design chỉ thêm in-process,
additive infrastructure; xem Complexity Tracking).

## Key Decisions (digest - full rationale trong research.md)

1. **Boundary gate:** rules `dependency-cruiser` cấm import internals của module khác; module
   chỉ reachable qua barrel **`public-api.ts`**. ESLint `no-restricted-imports` cho
   editor-time feedback. Violations nằm trong explicit waiver allow-list.
2. **Domain events + outbox:** producers write state change **và** `outbox` doc trong một
   `session.withTransaction` (pattern đã dùng trong `ranking`). Polling dispatcher
   (`@nestjs/schedule`) deliver pending events tới in-process handler registry sau
   **broker-agnostic `EventRelay` port**; at-least-once, handlers idempotent, dedup qua
   unique index `processed_events`.
3. **Idempotency:** header `Idempotency-Key` trên state-changing commands, checked bởi
   interceptor against collection `idempotency_keys` (unique + TTL); required cho
   designated critical commands.
4. **Correlation id:** `nestjs-cls` (AsyncLocalStorage) seeded từ id của
   `RequestIdMiddleware` hiện có; inject vào Winston logs và field `correlationId` của mọi
   outbox event.
5. **Contract freeze:** golden snapshot của generated OpenAPI JSON + maintained Socket.IO
   event catalog; Jest test fail trên mọi diff.
6. **Pilot slice:** thay direct call `ExamService -> RankingService.awardPoints()` bằng
   `ExamCompleted` (outbox) -> ranking handler (atomic point+tier theo ADR-007), remove
   deep import `exams -> ranking`.

## Project Structure

### Documentation (feature này)

```text
specs/001-backend-extraction-readiness/
├── plan.md              # File này
├── research.md          # Phase 0 - decisions & rationale
├── data-model.md        # Phase 1 - outbox/processed/idempotency + ownership model
├── quickstart.md        # Phase 1 - cách validate từng story end-to-end
├── contracts/           # Phase 1 - internal contracts (events, outbox, idempotency, boundary, snapshot)
└── tasks.md             # Phase 2 - created by /speckit-tasks (NOT here)
```

### Source Code (backend submodule)

```text
backend/src/
├── common/
│   ├── events/                 # NEW - domain-event base envelope, Outbox writer,
│   │                           #       dispatcher (schedule-driven), EventRelay port,
│   │                           #       in-process relay, handler registry, processed-events
│   ├── idempotency/            # NEW - Idempotency-Key interceptor + store
│   ├── cls/                    # NEW (or extend middleware/) - nestjs-cls seeding correlationId
│   ├── middleware/             # RequestIdMiddleware (exists) -> feeds CLS
│   ├── filters/ interceptors/ response/ logger/ monitoring/ security/ storage/ jobs/ utils/  # existing
├── config/                     # existing typed config (+ outbox/idempotency config)
└── modules/<module>/
    ├── public-api.ts           # NEW - only sanctioned import surface cho modules khác
    ├── events/                 # NEW - domain-event definitions + handlers của module này
    ├── <module>.controller.ts  service(s)/ repositories/ schemas/ dto/   # existing layering

backend/.dependency-cruiser.js  # NEW - boundary rules + waiver allow-list
backend/test/contract/          # NEW - OpenAPI + Socket.IO snapshot (golden) tests
```

**Structure Decision**: Đây là một single backend service (không phải multi-project).
Shared machinery nằm trong `backend/src/common/{events,idempotency,cls}`; mỗi domain module
có thêm `public-api.ts` và folder `events/`. Không module nào bị relocate.

## Complexity Tracking

New infrastructure (outbox, dispatcher, CLS, idempotency, boundary gate) thêm moving parts.
Việc này **justified and bounded**:

| Addition | Why needed | Why simpler alternative insufficient |
|----------|------------|--------------------------------------|
| Transactional outbox + dispatcher | Atomic, at-least-once domain events survive crash; prerequisite cho event-driven extraction (SAD §4.4/§4.5) | Plain in-process `EventEmitter` không durable/atomic - event mất khi crash giữa DB write và publish |
| `EventRelay` port (broker-agnostic) | Cho phép real broker slot in về sau với zero producer change | Emit trực tiếp tới một broker/emitter cụ thể couple producers với transport hôm nay |
| `nestjs-cls` correlation propagation | Carry existing request id vào service calls, events, logs mà không threading params | Manual parameter threading invasive và error-prone xuyên 24 modules |
| Idempotency store | Safe retries -> prerequisite cho at-least-once delivery & future cross-service calls | Không có nó, retries double-apply effects (ví dụ double points) |
| `dependency-cruiser` gate | Automated, enforceable boundary rule trong CI | Convention-only boundaries erode silently; reviewers miss deep imports |

Mọi addition đều **in-process and additive** - không broker, gateway, hoặc DB split lúc này
(FR-019), nên chưa phát sinh distributed-systems cost ở stage này.

## Phase Notes

- **Phase 0 -> [research.md](./research.md):** tooling/design decisions với rationale &
  alternatives (boundary tool, outbox-on-Mongo, CLS, idempotency, contract snapshot).
- **Phase 1 -> [data-model.md](./data-model.md), [contracts/](./contracts/),
  [quickstart.md](./quickstart.md):** collections & indexes, internal contracts, và
  runnable validation scenarios (bao gồm Exam -> ranking pilot).
- **Phase 2 (`/speckit-tasks`):** dependency-ordered tasks grouped theo năm stories, bắt
  đầu bằng shared machinery + pilot slice.

