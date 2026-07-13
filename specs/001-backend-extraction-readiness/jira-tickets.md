# Jira Tickets — Backend Extraction-Readiness Refactor

Generated from [tasks.md](./tasks.md) · [plan.md](./plan.md) · [spec.md](./spec.md).
Structure: **1 Epic + 8 Stories**; each Story bundles its tasks as a sub-task checklist
(a ticket may contain multiple tasks). Copy each block into Jira. Adjust project key,
assignees, and estimates to your board.

**Conventions**
- **Project/Component:** Backend (`ccmg-zalominiapp-service`)
- **Labels:** `extraction-readiness`, `architecture`, `tech-debt`
- **Priority mapping:** P1→Highest · P2→High · P3→High · P4→Medium · P5→Medium · enabler→High · polish→Low
- **Behavior-preserving:** no external REST/Socket.IO contract change; no client change; no broker/gateway/DB-split (deferred).
- Task IDs (T0xx) reference [tasks.md](./tasks.md).

---

## EPIC — QB: Backend Extraction-Readiness Refactor

- **Issue type:** Epic
- **Priority:** High
- **Labels:** `extraction-readiness`, `architecture`, `tech-debt`
- **Component:** Backend

**Description**
Harden the `backend` NestJS modular monolith so future service extraction is a mechanical
move (per SAD §3.1 — Extraction-readiness discipline), while the product stays a modular
monolith today (monolith-first; extract on trigger). Five disciplines: enforce module
boundaries, repository-encapsulated data with single-owner collections, domain events +
transactional outbox, idempotent commands + correlation-id propagation, and a
gateway-ready edge with frozen external contracts.

**Goal / value:** turn "extract a service in weeks (rewrite)" into "extract in days (config
+ data move)" without paying distributed-systems cost now.

**Out of scope:** actual microservice split, real message broker or API-gateway product,
database-per-service physical split, client changes, new features.

**Epic acceptance (rolls up story ACs):**
- Boundary gate green in CI; every collection has one owning module.
- Domain-event/outbox machinery live; Exam→ranking runs event-driven (no direct call).
- State-changing commands idempotent; correlation id flows end-to-end.
- External contract snapshot diff empty; extraction dry-run documented.

**Child stories:** QB-1 … QB-8 (below).

---

## QB-1 — Setup & tooling

- **Issue type:** Story (Enabler) · **Priority:** High · **Epic:** QB-Epic
- **Estimate:** 3 pts · **Labels:** `extraction-readiness`, `enabler`

**Description**
Install and wire the tooling the rest of the epic depends on, with no behavior change.

**Acceptance criteria**
- `dependency-cruiser` (dev) and `nestjs-cls` installed via npm (no lockfile mixing).
- `boundaries` and `test:contract` npm scripts exist and run (no-op is fine initially).
- New typed config namespaces load (`outbox`, `idempotency`).
- CI merge gate includes `lint`, `type-check`, `test` (Constitution §V).

**Tasks**
- [ ] T001 — Add dev dep `dependency-cruiser` + runtime `nestjs-cls` in `backend/package.json`.
- [ ] T002 — Add npm scripts `boundaries` + `test:contract`; wire into CI gate alongside `lint`, `type-check` (`tsc --noEmit`/`nest build`), `test`.
- [ ] T003 — Add config `backend/src/config/outbox.config.ts` + `idempotency.config.ts`; register in `config/index.ts`.
- [ ] T004 — Scaffold folders: `src/common/{cls,events,idempotency}/`, `test/contract/`.

**Dependencies:** none (first phase).

---

## QB-2 — Foundational: correlation context (CLS)

- **Issue type:** Story (Enabler) · **Priority:** High · **Epic:** QB-Epic
- **Estimate:** 5 pts · **Labels:** `extraction-readiness`, `enabler`, `observability`

**Description**
Carry the existing edge request id (`RequestIdMiddleware`, `x-request-id`) through service
calls, events, and logs via AsyncLocalStorage. Shared prerequisite for QB-5 (events) and
QB-6 (idempotency/correlation).

**Acceptance criteria**
- Every request has a correlation id available in services without param threading.
- Winston log lines include the correlation id (no-op when absent).
- Id is stable within a request (verified by test).

**Tasks**
- [ ] T005 — `src/common/cls/cls.module.ts` (nestjs-cls), registered globally in `app.module.ts`.
- [ ] T006 — Seed CLS `correlationId` from `x-request-id` in `request-id.middleware.ts` (header behavior unchanged).
- [ ] T007 — `src/common/cls/correlation.ts` read-only accessor.
- [ ] T008 — Include `correlationId` in Winston format (`src/common/logger/`).
- [ ] T009 — Test: correlation id present + stable per request (`test/common/correlation.spec.ts`).

**Dependencies:** QB-1.

---

## QB-3 — US1: Enforced module boundaries  🎯 MVP

- **Issue type:** Story · **Priority:** Highest · **Epic:** QB-Epic
- **Estimate:** 8 pts · **Labels:** `extraction-readiness`, `architecture`, `mvp`

**Description**
Prevent cross-module coupling automatically: modules interact only through each module's
`public-api.ts`; deep imports fail CI. Biggest lever for cheap extraction; stops new
coupling accruing while the rest proceeds.

**Acceptance criteria (SC-001)**
- `npm run boundaries` is green in CI and blocks merges that introduce a deep import.
- A planted import into another module's repository/schema fails the gate naming it; via
  `public-api.ts` it passes.
- All pre-existing violations are removed or captured in an explicit, justified waiver list.

**Tasks**
- [ ] T010 — Author `backend/.dependency-cruiser.js` (forbid module internals; allow only `public-api.ts` + `common/*`; waiver allow-list).
- [ ] T011 — ESLint `no-restricted-imports` mirror in `eslint.config.mjs` (editor feedback).
- [ ] T012 — Inventory current violations into the waiver list (justified baseline).
- [ ] T013 — `public-api.ts` for pilot modules `exams`, `ranking`.
- [ ] T014 — `public-api.ts` for the remaining 22 modules (public surface only).
- [ ] T015 — Switch trivial cross-module imports to `public-api.ts`.
- [ ] T016 — Test: gate passes clean + planted deep import fails (`test/architecture/boundaries.spec.ts`).

**Dependencies:** QB-1. **Independent** of QB-2/4/5/6.

---

## QB-4 — US2: Repository-encapsulated data, single-owner collections

- **Issue type:** Story · **Priority:** High · **Epic:** QB-Epic
- **Estimate:** 8 pts · **Labels:** `extraction-readiness`, `data-ownership`

**Description**
All DB access goes through the owning module's repository; every collection has exactly one
owning module — making a future database-per-service split a data move, not a rewrite.

**Acceptance criteria (SC-002)**
- Committed collection-ownership map lists exactly one owner per collection (no TBDs).
- No controller/foreign module imports another module's schema/model (enforced by gate).
- Cross-module data needs go through the owner's `public-api.ts` or a domain event.

**Tasks**
- [ ] T017 — Commit `backend/docs/collection-ownership.md` (resolve all TBDs from data-model §5).
- [ ] T018 — Extend `.dependency-cruiser.js`: forbid importing another module's `*.schema.ts`/model.
- [ ] T019 — Audit direct foreign-model/schema access across `src/modules/**`.
- [ ] T020 — Refactor offenders to owner `public-api.ts` (or event); remove their waivers.
- [ ] T021 — Ensure each module accesses only its own collections via `repositories/`.
- [ ] T022 — Test: no foreign schema imports + one-owner-per-collection (`test/architecture/data-ownership.spec.ts`).

**Dependencies:** QB-3 (gate enforces ownership).

---

## QB-5 — US3: Domain events + transactional outbox (PILOT)

- **Issue type:** Story · **Priority:** High · **Epic:** QB-Epic
- **Estimate:** 13 pts · **Labels:** `extraction-readiness`, `events`, `pilot`
- **Note:** Largest story — split into the two sub-groups below if your board prefers
  smaller tickets (5a: platform machinery, 5b: pilot slice).

**Description**
Introduce a broker-agnostic domain-event system: events written **atomically** to an
outbox with their state change, delivered in-process by a scheduled dispatcher. First
vertical slice replaces the current **direct** `ExamService → RankingService.awardPoints()`
call with an `ExamCompleted` event. Only `ExamCompleted` ships now; the other cataloged
events are defined-but-deferred.

**Acceptance criteria (SC-005)**
- Completing a mock exam writes exactly one `ExamCompleted` outbox row in the **same
  transaction** as the attempt result (rollback → neither persists).
- The dispatcher delivers it; `ranking` awards points + updates tier atomically.
- Crash between DB write and dispatch → exactly-once effect on restart (no double points).
- The `exams → ranking` deep import is removed (waiver deleted).

**Tasks — 5a Platform machinery**
- [ ] T023 — `DomainEvent` envelope type (`src/common/events/domain-event.ts`).
- [ ] T024 — `outbox` schema (`{status,occurredAt}` + unique `{eventId}`).
- [ ] T025 — `processed_events` schema (unique `{handler,eventId}`).
- [ ] T026 — `OutboxWriter` — writes event inside caller's `session.withTransaction`, stamps `correlationId` from CLS.
- [ ] T027 — `EventRelay` port + `InProcessRelay`.
- [ ] T028 — Handler registry (`{type → handler[]}`, stable handler ids).
- [ ] T029 — `OutboxDispatcher` (`@nestjs/schedule`): scan pending → relay → record dedup → mark dispatched/attempts/failed.
- [ ] T030 — `EventsModule` wired into `app.module.ts`.

**Tasks — 5b Pilot slice (exams → ranking)**
- [ ] T031 — Define `ExamCompleted` event + payload (`exams/events/exam-completed.event.ts`); export from `exams/public-api.ts`.
- [ ] T032 — Emit `ExamCompleted` via `OutboxWriter` in the attempt-save transaction; **remove** direct `RankingService`/`RankingModule` usage in `exams`.
- [ ] T033 — `ranking.onExamCompleted` handler: award points + recompute tier atomically (ADR-007), idempotent via `processed_events`.
- [ ] T034 — Remove the obsolete `exams→ranking` waiver.
- [ ] T035 — Test: outbox row atomic with attempt result (`test/events/outbox-atomicity.spec.ts`).
- [ ] T036 — Test: crash between write & dispatch → exactly-once (`test/events/dispatch-crash.e2e-spec.ts`).
- [ ] T037 — Test: `eventId` redelivery deduped (`test/events/dedup.spec.ts`).

**Dependencies:** QB-2 (CLS).

---

## QB-6 — US4: Idempotent commands + end-to-end correlation

- **Issue type:** Story · **Priority:** Medium · **Epic:** QB-Epic
- **Estimate:** 8 pts · **Labels:** `extraction-readiness`, `reliability`

**Description**
State-changing commands become safely retryable via an `Idempotency-Key`; the correlation
id is stamped onto emitted events and logs.

**Acceptance criteria (SC-004, SC-006)**
- Same `Idempotency-Key` twice → effect applied once, identical response; same key +
  different body → 409.
- One request's `correlationId` is identical across request log, dispatcher, handler, and
  the emitted event payload.

**Tasks**
- [ ] T038 — `idempotency_keys` schema (unique `{key,route}` + TTL on `createdAt`).
- [ ] T039 — `IdempotencyStore` (in-progress → completed with `responseSnapshot`; `requestHash` reuse detection).
- [ ] T040 — `IdempotencyInterceptor` (replay on completed; 409 on in-progress/hash mismatch); wire `IdempotencyModule`.
- [ ] T041 — Apply to designated critical commands (exam submit / ranking-affecting) via config required-routes.
- [ ] T042 — Stamp `correlationId` on every emitted event + handler logs (verify Foundational wiring).
- [ ] T043 — Test: duplicate key → one effect + identical response; hash mismatch → 409 (`test/idempotency/idempotency.e2e-spec.ts`).
- [ ] T044 — Test: correlation id identical across request/dispatcher/handler/event (`test/events/correlation-propagation.spec.ts`).

**Dependencies:** QB-2 (CLS); reuses QB-5 `processed_events` for consumer dedup.

---

## QB-7 — US5: Gateway-ready edge + frozen contracts

- **Issue type:** Story · **Priority:** Medium · **Epic:** QB-Epic
- **Estimate:** 5 pts · **Labels:** `extraction-readiness`, `contract-first`

**Description**
Freeze external contracts (verify no client-visible change) and keep edge cross-cutting
concerns centralized so a real API gateway can front them later transparently.

**Acceptance criteria (SC-003)**
- Contract-snapshot test (OpenAPI + Socket.IO catalog) diff is empty; changing an endpoint
  shape fails the test until the golden is intentionally updated.
- Edge concerns (validation, response envelope, error format, guards, throttler,
  request-id) confirmed centralized.

**Tasks**
- [ ] T045 — Generate OpenAPI golden snapshot (`test/contract/__snapshots__/openapi.golden.json`).
- [ ] T046 — Author Socket.IO event catalog golden (`test/contract/socket-events.catalog.md`).
- [ ] T047 — Contract-snapshot test (`openapi.contract.spec.ts` + `socket-events.contract.spec.ts`) wired to `test:contract`.
- [ ] T048 — Audit + document gateway-ready edge (`backend/docs/edge-architecture.md`).

**Dependencies:** QB-1. **Independent** of QB-2/4/5/6 (can run parallel to QB-3).

---

## QB-8 — Polish & cross-cutting

- **Issue type:** Story · **Priority:** Low · **Epic:** QB-Epic
- **Estimate:** 5 pts · **Labels:** `extraction-readiness`, `polish`

**Description**
Burn down waivers, add ops signals, verify guardrails, prove extraction cost, and run the
full validation.

**Acceptance criteria (SC-007, SC-008, FR-017)**
- Boundary waivers at zero (or documented, justified residue).
- Coverage on touched modules ≥ pre-refactor baseline.
- Constitution §II preserved (strict TS, runtime validation) with type-check in the gate.
- A documented extraction dry-run shows a seam extractable as config + data move (days,
  not weeks).
- Full quickstart + regression gate green.

**Tasks**
- [ ] T049 — Roll out `public-api.ts` consumption; burn down waivers to zero.
- [ ] T050 — Outbox ops signals: Prometheus metrics + alert for `failed`/aged-`pending`.
- [ ] T051 — Verify coverage ≥ baseline (SC-008); record before/after in PR.
- [ ] T052 — Update docs: SAD §3.1 status (correlation ✅, outbox/dispatcher + pilot delivered) in `q-broker-docs/{en,vi}`; refresh `backend/README.md`.
- [ ] T053 — Verify Constitution §II preserved (FR-017): tsconfig strictness, no new `any`, DTO validation, type-check in gate.
- [ ] T054 — Extraction dry-run of one seam → `backend/docs/extraction-dry-run.md` (SC-007).
- [ ] T055 — Run full [quickstart.md](./quickstart.md) end-to-end; regression gate (`lint` + `type-check` + `test` + `boundaries` + `test:contract`) green.

**Dependencies:** all stories (final phase).

---

## Suggested board order

1. **QB-1** (Setup) → then **QB-3 (MVP)** and **QB-7** in parallel.
2. **QB-2** (CLS) unblocks **QB-5 (pilot)** and **QB-6**.
3. **QB-4** after QB-3. **QB-8** last.

| Ticket | Story | Priority | Pts | Depends on |
|--------|-------|----------|-----|------------|
| QB-1 | Setup & tooling | High | 3 | — |
| QB-2 | Foundational (CLS) | High | 5 | QB-1 |
| QB-3 | US1 Module boundaries (MVP) | Highest | 8 | QB-1 |
| QB-4 | US2 Data ownership | High | 8 | QB-3 |
| QB-5 | US3 Events + outbox (pilot) | High | 13 | QB-2 |
| QB-6 | US4 Idempotency + correlation | Medium | 8 | QB-2 (QB-5) |
| QB-7 | US5 Contract freeze + edge | Medium | 5 | QB-1 |
| QB-8 | Polish & cross-cutting | Low | 5 | all |

_Total: ~55 pts across 8 stories under 1 epic._
