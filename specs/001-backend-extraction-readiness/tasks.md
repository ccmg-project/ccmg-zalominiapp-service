---
description: "Task list — Backend Extraction-Readiness Refactor"
---

# Tasks: Backend Extraction-Readiness Refactor

**Input**: Design documents from `specs/001-backend-extraction-readiness/`
**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED — the spec explicitly requires them (FR-018) and Constitution §IV
mandates them (boundary gate, outbox atomicity, idempotency, contract snapshot).

**Scope**: `backend` submodule only. Behavior-preserving; no external contract change; no
broker/gateway/DB-split (FR-019). All paths are under `backend/`.

## Format: `[ID] [P?] [Story?] Description`
- **[P]** = parallelizable (different files, no incomplete dependency).
- **[US#]** = the user story a task belongs to (Setup/Foundational/Polish have no label).

---

## Phase 1: Setup (project initialization)

- [ ] T001 Add dev dependency `dependency-cruiser` and runtime `nestjs-cls` in `backend/package.json` (npm; no lockfile mixing).
- [ ] T002 [P] Add npm scripts `boundaries` (runs dependency-cruiser) and `test:contract` (runs the contract-snapshot suite) in `backend/package.json`; wire both into the CI merge gate alongside `lint`, **`type-check`** (`tsc --noEmit`/`nest build`), and `test` (Constitution §V).
- [ ] T003 [P] Add typed config namespaces `backend/src/config/outbox.config.ts` (poll interval, max attempts, retention) and `backend/src/config/idempotency.config.ts` (TTL, required-routes list); register them in `backend/src/config/index.ts`.
- [ ] T004 [P] Create the empty module folders/barrels scaffolding: `backend/src/common/cls/`, `backend/src/common/events/`, `backend/src/common/idempotency/`, and `backend/test/contract/`.

**Checkpoint**: deps installed, scripts runnable (no-op), config namespaces load.

---

## Phase 2: Foundational (blocking prerequisites for US3 & US4)

**Purpose**: correlation context shared by domain events (US3) and idempotency/observability (US4). US1/US5 do NOT depend on this phase.

- [ ] T005 Create CLS module `backend/src/common/cls/cls.module.ts` using `nestjs-cls`, registered globally in `backend/src/app.module.ts`.
- [ ] T006 Seed the CLS `correlationId` from the existing `x-request-id` in `backend/src/common/middleware/request-id.middleware.ts` (extend it to write into CLS; keep header behavior unchanged).
- [ ] T007 [P] Add a `correlationId` accessor `backend/src/common/cls/correlation.ts` (read-only helper over CLS).
- [ ] T008 Include `correlationId` in the Winston log format in `backend/src/common/logger/` (pull from CLS; no-op when absent).
- [ ] T009 [P] Test: correlation id is present in logs and stable within a request in `backend/test/common/correlation.spec.ts`.

**Checkpoint**: every request carries a correlation id through services and logs.

---

## Phase 3: User Story 1 — Enforced module boundaries (Priority: P1) 🎯 MVP

**Goal**: cross-module coupling is prevented automatically; modules interact only via `public-api.ts`.
**Independent test**: plant a deep import into another module's repository/schema → `npm run boundaries` FAILS naming it; route via `public-api.ts` → passes. (SC-001)

- [ ] T010 [US1] Author `backend/.dependency-cruiser.js`: forbid imports that reach into `src/modules/*/` internals from another module; allow only `src/modules/*/public-api.ts`; allow `src/common/*`; include an explicit, commented **waiver allow-list** array. (See `contracts/module-public-api.md`.)
- [ ] T011 [P] [US1] Add ESLint `no-restricted-imports` (editor-time feedback mirroring the boundary rule) in `backend/eslint.config.mjs`.
- [ ] T012 [US1] Run the gate once, inventory ALL current cross-module violations into `backend/.dependency-cruiser.js` waivers with a one-line justification each (baseline; to be burned down).
- [ ] T013 [P] [US1] Create `public-api.ts` for the pilot modules first: `backend/src/modules/exams/public-api.ts`, `backend/src/modules/ranking/public-api.ts` (export only service interface(s) + shared DTOs/event types).
- [ ] T014 [P] [US1] Create `public-api.ts` for the remaining 22 modules under `backend/src/modules/*/public-api.ts` (export public surface only; internals stay unexported).
- [ ] T015 [US1] Switch existing cross-module imports to consume `public-api.ts` where trivially possible; leave non-trivial ones waived (they burn down in US2/US3).
- [ ] T016 [US1] Test: boundary gate passes clean AND a planted deep import fails — `backend/test/architecture/boundaries.spec.ts` (invokes the gate; asserts exit code).

**Checkpoint (MVP)**: `npm run boundaries` is green in CI and blocks new deep imports.

---

## Phase 4: User Story 2 — Repository-encapsulated data, single-owner collections (Priority: P2)

**Goal**: all DB access via the owning module's repository; each collection has exactly one owner.
**Independent test**: no controller/foreign module imports another module's schema/model; the committed ownership map lists exactly one owner per collection. (SC-002)
**Depends on**: US1 (boundary gate exists to enforce).

- [ ] T017 [US2] Commit the authoritative collection-ownership map to `backend/docs/collection-ownership.md` from [data-model.md §5](./data-model.md); resolve every **TBD** (users/questions/notifications/registration/admin-auth) by inspecting each schema's registration.
- [ ] T018 [US2] Extend `backend/.dependency-cruiser.js` with a rule forbidding any module from importing another module's `*.schema.ts`/Mongoose model (schemas are module-private).
- [ ] T019 [P] [US2] Audit for direct foreign-model/schema access (controllers or foreign modules) across `backend/src/modules/**`; list offenders in the PR description.
- [ ] T020 [US2] Refactor each offender to go through the owner's `public-api.ts` (or defer to a domain event where a read can become event-driven), removing its waiver.
- [ ] T021 [P] [US2] Ensure each module reads/writes ONLY its own collections via its `repositories/` layer (no model access from controllers); fix violations in place.
- [ ] T022 [US2] Test: `backend/test/architecture/data-ownership.spec.ts` asserts (a) no foreign schema imports, (b) every collection in the map has exactly one owner.

**Checkpoint**: single-owner data confirmed; foreign schema access impossible.

---

## Phase 5: User Story 3 — Domain events + transactional outbox — PILOT (Priority: P3)

**Goal**: meaningful state changes emit domain events written atomically to an outbox and delivered in-process, broker-agnostic.
**Independent test**: complete a mock exam → one `ExamCompleted` outbox row in the same txn as the attempt result → dispatcher delivers → ranking awards points/tier; crash between write and dispatch → exactly-once on restart. (SC-005)
**Depends on**: Foundational (CLS).

> **Scope note (FR-008):** only the pilot event **`ExamCompleted`** ships in this feature.
> The other cataloged events in [`contracts/domain-events.md`](./contracts/domain-events.md)
> (`AnswerAnsweredWrong`, `LessonCompleted`, `PracticeCompleted`, `PointsAwarded`,
> `TierChanged`) are **defined but deferred** to incremental rollout — the machinery built
> here (T023–T030) makes each a small add later, but they are intentionally NOT tasked now.

### Platform machinery (common/events)

- [ ] T023 [P] [US3] Define the `DomainEvent` envelope type in `backend/src/common/events/domain-event.ts` (eventId, type, occurredAt, aggregateType, aggregateId, correlationId, version, payload) per [data-model.md §1](./data-model.md).
- [ ] T024 [P] [US3] Create the `outbox` schema `backend/src/common/events/schemas/outbox.schema.ts` with indexes `{status,occurredAt}` and unique `{eventId}` (data-model §2).
- [ ] T025 [P] [US3] Create the `processed_events` schema `backend/src/common/events/schemas/processed-event.schema.ts` with unique `{handler,eventId}` (data-model §3).
- [ ] T026 [US3] Implement `OutboxWriter` in `backend/src/common/events/outbox-writer.ts` — writes an event row **inside a caller-provided `session.withTransaction`**, stamping `correlationId` from CLS.
- [ ] T027 [US3] Define the broker-agnostic `EventRelay` port `backend/src/common/events/event-relay.port.ts` and an `InProcessRelay` `backend/src/common/events/in-process-relay.ts` that dispatches to the handler registry.
- [ ] T028 [US3] Implement the handler registry `backend/src/common/events/event-handler.registry.ts` (register `{type → handler[]}`; each handler has a stable id for dedup).
- [ ] T029 [US3] Implement the `@nestjs/schedule`-driven `OutboxDispatcher` in `backend/src/common/events/outbox-dispatcher.service.ts` — scans `pending`, delivers via relay, records `processed_events` (dedup), marks `dispatched`/`attempts++`/`failed`.
- [ ] T030 [US3] Wire `EventsModule` `backend/src/common/events/events.module.ts` and register it in `app.module.ts`.

### Pilot vertical slice (exams → ranking)

- [ ] T031 [P] [US3] Define `ExamCompleted` event + payload in `backend/src/modules/exams/events/exam-completed.event.ts` (per `contracts/domain-events.md`); export the type from `exams/public-api.ts`.
- [ ] T032 [US3] In `backend/src/modules/exams/services/exam.service.ts`, wrap attempt-result persistence in a transaction and emit `ExamCompleted` via `OutboxWriter` in that same transaction; **remove** the direct `RankingService` import/`awardPoints()` call and the `RankingModule` import in `exams.module.ts`.
- [ ] T033 [US3] Add `ranking.onExamCompleted` handler `backend/src/modules/ranking/events/on-exam-completed.handler.ts` — awards points + recomputes tier atomically (ADR-007), idempotent via `processed_events`; register it with the handler registry.
- [ ] T034 [US3] Update `backend/.dependency-cruiser.js` to remove the now-obsolete `exams→ranking` waiver (proves the coupling is gone).

### Tests

- [ ] T035 [P] [US3] Test: outbox row is written in the SAME transaction as the attempt result (rollback → neither persists) in `backend/test/events/outbox-atomicity.spec.ts`.
- [ ] T036 [P] [US3] Test: at-least-once + exactly-once effect — simulate crash between write and dispatch; on restart the event delivers once, points not double-applied — `backend/test/events/dispatch-crash.e2e-spec.ts`.
- [ ] T037 [P] [US3] Test: redelivery of the same `eventId` is deduped by `processed_events` in `backend/test/events/dedup.spec.ts`.

**Checkpoint**: Exam→points/tier runs fully event-driven; no `exams→ranking` import.

---

## Phase 6: User Story 4 — Idempotent commands + end-to-end correlation (Priority: P4)

**Goal**: state-changing commands are safely retryable; correlation id flows into events + logs.
**Independent test**: POST a command twice with the same `Idempotency-Key` → effect applied once, identical response; the emitted event and logs share one `correlationId`. (SC-004, SC-006)
**Depends on**: Foundational (CLS); reuses US3's `processed_events` for consumer dedup.

- [ ] T038 [P] [US4] Create the `idempotency_keys` schema `backend/src/common/idempotency/schemas/idempotency-key.schema.ts` with unique `{key,route}` and TTL on `createdAt` (data-model §4).
- [ ] T039 [US4] Implement `IdempotencyStore` `backend/src/common/idempotency/idempotency.store.ts` (insert `in-progress` → complete with `responseSnapshot`; detect reuse via `requestHash`).
- [ ] T040 [US4] Implement `IdempotencyInterceptor` `backend/src/common/idempotency/idempotency.interceptor.ts` — reads `Idempotency-Key`, replays stored response on `completed`, 409 on in-progress / hash-mismatch; wire `IdempotencyModule` into `app.module.ts`.
- [ ] T041 [US4] Apply idempotency to designated critical state-changing commands (start with exam submit / any ranking-affecting command) via the configured required-routes list from `idempotency.config.ts`.
- [ ] T042 [US4] Ensure `correlationId` is stamped on every emitted `DomainEvent` (via `OutboxWriter`, from CLS) and present in handler logs — verify wiring from Foundational (T005–T008).
- [ ] T043 [P] [US4] Test: duplicate command with same key applies effect once + identical response; different `requestHash` for same key → 409 — `backend/test/idempotency/idempotency.e2e-spec.ts`.
- [ ] T044 [P] [US4] Test: one request's `correlationId` is identical across request log, dispatcher, handler, and the event payload — `backend/test/events/correlation-propagation.spec.ts`.

**Checkpoint**: retries are safe; requests are traceable end-to-end.

---

## Phase 7: User Story 5 — Gateway/BFF-ready edge, frozen contracts (Priority: P5)

**Goal**: external contracts unchanged; edge concerns centralized and gateway-frontable.
**Independent test**: contract-snapshot diff is empty; changing an endpoint shape fails the test until the golden is intentionally updated. (SC-003)
**Depends on**: Setup only (independent of US2–US4).

- [ ] T045 [P] [US5] Generate the OpenAPI golden snapshot from the existing Swagger document into `backend/test/contract/__snapshots__/openapi.golden.json` (see `contracts/external-contract-snapshot.md`).
- [ ] T046 [P] [US5] Author the Socket.IO event catalog golden `backend/test/contract/socket-events.catalog.md` (names + payload shapes) from `notifications`/WS gateways.
- [ ] T047 [US5] Implement the contract-snapshot test `backend/test/contract/openapi.contract.spec.ts` + `socket-events.contract.spec.ts` (diff current vs golden; fail on change) wired to `npm run test:contract`.
- [ ] T048 [US5] Audit that edge concerns (ValidationPipe, ResponseInterceptor, GlobalExceptionFilter, auth guards, SecurityThrottlerGuard, request-id) remain centralized at the edge (not per-module); document the gateway-ready edge in `backend/docs/edge-architecture.md`.

**Checkpoint**: contracts provably frozen; edge is gateway-shaped.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [ ] T049 [P] Roll out `public-api.ts` consumption everywhere and burn down remaining `.dependency-cruiser.js` waivers to zero (or documented, justified residue).
- [ ] T050 [P] Add outbox ops signals: Prometheus metrics + alert for `failed`/aged-`pending` rows in `backend/src/common/monitoring/`.
- [ ] T051 [P] Verify test coverage on touched modules is ≥ pre-refactor baseline (SC-008); record before/after in the PR.
- [ ] T052 [P] Update docs: mark SAD §3.1 correlation-id ✅ and note outbox/dispatcher + Exam→ranking pilot delivered in `q-broker-docs/{en,vi}/architecture/sad.md`; refresh `backend/README.md`.
- [ ] T053 [P] Verify Constitution §II is preserved (FR-017): `tsconfig` strictness unchanged, no new `any` at boundaries, DTO/`class-validator` still applied at the edge, and confirm `type-check` (`tsc --noEmit`/`nest build`) is part of the CI gate.
- [ ] T054 Perform and document an **extraction dry-run** of one seam (Notification, Media, or `ranking`) proving it is scoped as configuration + data movement with **no business-logic rewrite**; record the effort estimate in `backend/docs/extraction-dry-run.md` (SC-007).
- [ ] T055 Run the full [quickstart.md](./quickstart.md) validation end-to-end; confirm all five story checkpoints and the regression gate (`lint` + `type-check` + `test` + `boundaries` + `test:contract`) are green.

---

## Dependencies & Execution Order

```
Setup (P1) ──┬─────────────────────────────────────────────► US5 (P5)  [independent]
             │
             ├─► US1 (P1, MVP) ─► US2 (P2)
             │
             └─► Foundational (P2: CLS) ─┬─► US3 (P3, pilot)
                                         └─► US4 (P4)   [US4 reuses US3 processed_events for consumer dedup]
                                                          │
All stories ─────────────────────────────────────────────┴─► Polish (P8)
```

- **US1** needs only Setup → it is the **MVP**.
- **US2** depends on US1 (the gate enforces ownership).
- **US3** and **US4** depend on Foundational (CLS); US4's consumer-dedup reuses US3's `processed_events` (do US3 first, or stub the collection).
- **US5** is independent (Setup only) — can run in parallel with US1/US2.

## Parallel Opportunities

- **Cross-story parallel**: US1 (boundaries) and US5 (contract freeze) can proceed concurrently.
- **Within Setup**: T002, T003, T004 are `[P]`.
- **Within US1**: T013/T014 (`public-api.ts` files) and T011 are `[P]`.
- **Within US3**: schemas/envelope T023–T025 `[P]`; tests T035–T037 `[P]`.
- **Within US4**: T038 and tests T043/T044 `[P]`.
- **Polish**: T049–T053 `[P]` (T054 dry-run and T055 final validation run sequentially/last).

## Implementation Strategy

- **MVP = US1 (P1)**: ship the boundary gate + `public-api.ts` first — it immediately stops
  new coupling while the rest proceeds, and is independently valuable.
- **Then the pilot (US3)** on Exam→ranking to prove the event/outbox pattern end-to-end
  before rolling events out to other flows.
- **Incremental**: US2 hardens data ownership; US4 adds idempotency/correlation; US5 freezes
  contracts; Polish burns down waivers and adds ops signals. Each phase is an independently
  testable increment (see per-phase Independent test + `quickstart.md`).
