# Jira Tickets - Backend Extraction-Readiness Refactor

Generated from [tasks.md](./tasks.md) · [plan.md](./plan.md) · [spec.md](./spec.md).
Structure: **1 Epic + 8 Stories**; mỗi Story bundle tasks của nó thành sub-task checklist
(một ticket có thể chứa nhiều tasks). Copy từng block vào Jira. Adjust project key,
assignees, và estimates theo board của bạn.

**Conventions**

- **Project/Component:** Backend (`ccmg-zalominiapp-service`)
- **Labels:** `extraction-readiness`, `architecture`, `tech-debt`
- **Priority mapping:** P1 -> Highest · P2 -> High · P3 -> High · P4 -> Medium ·
  P5 -> Medium · enabler -> High · polish -> Low
- **Behavior-preserving:** không external REST/Socket.IO contract change; không client
  change; không broker/gateway/DB-split (deferred).
- Task IDs (T0xx) reference [tasks.md](./tasks.md).

---

## EPIC - QB: Backend Extraction-Readiness Refactor

- **Issue type:** Epic
- **Priority:** High
- **Labels:** `extraction-readiness`, `architecture`, `tech-debt`
- **Component:** Backend

**Description**

Harden NestJS modular monolith trong `backend` để service extraction tương lai là một thao
tác cơ học (theo SAD §3.1 - Extraction-readiness discipline), trong khi sản phẩm hôm nay
vẫn là modular monolith (monolith-first; extract on trigger). Năm disciplines: enforce
module boundaries, repository-encapsulated data với single-owner collections, domain events
+ transactional outbox, idempotent commands + correlation-id propagation, và gateway-ready
edge với frozen external contracts.

**Goal / value:** biến "extract service trong vài tuần (rewrite)" thành "extract trong vài
ngày (config + data move)" mà chưa phải trả distributed-systems cost lúc này.

**Out of scope:** actual microservice split, real message broker hoặc API-gateway product,
database-per-service physical split, client changes, new features.

**Epic acceptance (roll up story ACs):**

- Boundary gate green trong CI; mỗi collection có một owning module.
- Domain-event/outbox machinery live; Exam -> ranking chạy event-driven (không direct call).
- State-changing commands idempotent; correlation id flow end-to-end.
- External contract snapshot diff rỗng; extraction dry-run documented.

**Child stories:** QB-1 ... QB-8 (bên dưới).

---

## QB-1 - Setup & tooling

- **Issue type:** Story (Enabler) · **Priority:** High · **Epic:** QB-Epic
- **Estimate:** 3 pts · **Labels:** `extraction-readiness`, `enabler`

**Description**

Install và wire tooling mà phần còn lại của epic phụ thuộc, không đổi behavior.

**Acceptance criteria**

- `dependency-cruiser` (dev) và `nestjs-cls` installed bằng npm (không mix lockfile).
- npm scripts `boundaries` và `test:contract` tồn tại và chạy được (no-op ban đầu vẫn OK).
- Typed config namespaces mới load được (`outbox`, `idempotency`).
- CI merge gate gồm `lint`, `type-check`, `test` (Constitution §V).

**Tasks**

- [ ] T001 - Add dev dep `dependency-cruiser` + runtime `nestjs-cls` trong `backend/package.json`.
- [ ] T002 - Add npm scripts `boundaries` + `test:contract`; wire vào CI gate cùng `lint`,
  `type-check` (`tsc --noEmit`/`nest build`), `test`.
- [ ] T003 - Add config `backend/src/config/outbox.config.ts` + `idempotency.config.ts`;
  register trong `config/index.ts`.
- [ ] T004 - Scaffold folders: `src/common/{cls,events,idempotency}/`, `test/contract/`.

**Dependencies:** none (first phase).

---

## QB-2 - Foundational: correlation context (CLS)

- **Issue type:** Story (Enabler) · **Priority:** High · **Epic:** QB-Epic
- **Estimate:** 5 pts · **Labels:** `extraction-readiness`, `enabler`, `observability`

**Description**

Carry edge request id hiện có (`RequestIdMiddleware`, `x-request-id`) qua service calls,
events, và logs bằng AsyncLocalStorage. Shared prerequisite cho QB-5 (events) và QB-6
(idempotency/correlation).

**Acceptance criteria**

- Mọi request có correlation id available trong services mà không param threading.
- Winston log lines include correlation id (no-op khi absent).
- Id stable trong một request (verified by test).

**Tasks**

- [ ] T005 - `src/common/cls/cls.module.ts` (`nestjs-cls`), registered globally trong
  `app.module.ts`.
- [ ] T006 - Seed CLS `correlationId` từ `x-request-id` trong `request-id.middleware.ts`
  (header behavior unchanged).
- [ ] T007 - `src/common/cls/correlation.ts` read-only accessor.
- [ ] T008 - Include `correlationId` trong Winston format (`src/common/logger/`).
- [ ] T009 - Test: correlation id present + stable per request (`test/common/correlation.spec.ts`).

**Dependencies:** QB-1.

---

## QB-3 - US1: Enforced module boundaries - MVP

- **Issue type:** Story · **Priority:** Highest · **Epic:** QB-Epic
- **Estimate:** 8 pts · **Labels:** `extraction-readiness`, `architecture`, `mvp`

**Description**

Prevent cross-module coupling automatically: modules chỉ tương tác qua `public-api.ts` của
mỗi module; deep imports fail CI. Đây là leverage lớn nhất cho cheap extraction; chặn
coupling mới tích tụ trong lúc phần còn lại tiến hành.

**Acceptance criteria (SC-001)**

- `npm run boundaries` green trong CI và block merges introduce deep import.
- Planted import vào repository/schema của module khác fail gate và naming it; qua
  `public-api.ts` thì pass.
- Mọi pre-existing violations được remove hoặc captured trong explicit, justified waiver list.

**Tasks**

- [ ] T010 - Author `backend/.dependency-cruiser.js` (forbid module internals; chỉ allow
  `public-api.ts` + `common/*`; waiver allow-list).
- [ ] T011 - ESLint `no-restricted-imports` mirror trong `eslint.config.mjs`
  (editor feedback).
- [ ] T012 - Inventory current violations vào waiver list (justified baseline).
- [ ] T013 - `public-api.ts` cho pilot modules `exams`, `ranking`.
- [ ] T014 - `public-api.ts` cho 22 modules còn lại (public surface only).
- [ ] T015 - Switch trivial cross-module imports sang `public-api.ts`.
- [ ] T016 - Test: gate passes clean + planted deep import fails
  (`test/architecture/boundaries.spec.ts`).

**Dependencies:** QB-1. **Independent** với QB-2/4/5/6.

---

## QB-4 - US2: Repository-encapsulated data, single-owner collections

- **Issue type:** Story · **Priority:** High · **Epic:** QB-Epic
- **Estimate:** 8 pts · **Labels:** `extraction-readiness`, `data-ownership`

**Description**

Mọi DB access đi qua repository của owning module; mỗi collection có đúng một owning
module - khiến database-per-service split trong tương lai là data move, không phải rewrite.

**Acceptance criteria (SC-002)**

- Committed collection-ownership map liệt kê đúng một owner cho mỗi collection (không TBD).
- Không controller/foreign module nào import schema/model của module khác (enforced by gate).
- Cross-module data needs đi qua `public-api.ts` của owner hoặc domain event.

**Tasks**

- [ ] T017 - Commit `backend/docs/collection-ownership.md` (resolve mọi TBD từ data-model §5).
- [ ] T018 - Extend `.dependency-cruiser.js`: forbid importing `*.schema.ts`/model của
  module khác.
- [ ] T019 - Audit direct foreign-model/schema access across `src/modules/**`.
- [ ] T020 - Refactor offenders tới owner `public-api.ts` (hoặc event); remove waivers.
- [ ] T021 - Ensure mỗi module chỉ access own collections qua `repositories/`.
- [ ] T022 - Test: no foreign schema imports + one-owner-per-collection
  (`test/architecture/data-ownership.spec.ts`).

**Dependencies:** QB-3 (gate enforce ownership).

---

## QB-5 - US3: Domain events + transactional outbox (PILOT)

- **Issue type:** Story · **Priority:** High · **Epic:** QB-Epic
- **Estimate:** 13 pts · **Labels:** `extraction-readiness`, `events`, `pilot`
- **Note:** Largest story - split thành hai sub-groups bên dưới nếu board thích tickets nhỏ
  hơn (5a: platform machinery, 5b: pilot slice).

**Description**

Introduce broker-agnostic domain-event system: events được ghi **atomically** vào outbox
cùng state change, delivered in-process bởi scheduled dispatcher. Vertical slice đầu tiên
replace direct call hiện tại `ExamService -> RankingService.awardPoints()` bằng event
`ExamCompleted`. Chỉ `ExamCompleted` ship bây giờ; các cataloged events khác
defined-but-deferred.

**Acceptance criteria (SC-005)**

- Completing mock exam ghi đúng một row outbox `ExamCompleted` trong **cùng transaction**
  với attempt result (rollback -> không cái nào persist).
- Dispatcher deliver nó; `ranking` awards points + updates tier atomically.
- Crash giữa DB write và dispatch -> exactly-once effect on restart (không double points).
- Deep import `exams -> ranking` được remove (waiver deleted).

**Tasks - 5a Platform machinery**

- [ ] T023 - `DomainEvent` envelope type (`src/common/events/domain-event.ts`).
- [ ] T024 - `outbox` schema (`{status,occurredAt}` + unique `{eventId}`).
- [ ] T025 - `processed_events` schema (unique `{handler,eventId}`).
- [ ] T026 - `OutboxWriter` - write event inside caller's `session.withTransaction`,
  stamp `correlationId` từ CLS.
- [ ] T027 - `EventRelay` port + `InProcessRelay`.
- [ ] T028 - Handler registry (`{type -> handler[]}`, stable handler ids).
- [ ] T029 - `OutboxDispatcher` (`@nestjs/schedule`): scan pending -> relay -> record
  dedup -> mark dispatched/attempts/failed.
- [ ] T030 - `EventsModule` wired vào `app.module.ts`.

**Tasks - 5b Pilot slice (exams -> ranking)**

- [ ] T031 - Define `ExamCompleted` event + payload
  (`exams/events/exam-completed.event.ts`); export từ `exams/public-api.ts`.
- [ ] T032 - Emit `ExamCompleted` qua `OutboxWriter` trong attempt-save transaction;
  **remove** direct `RankingService`/`RankingModule` usage trong `exams`.
- [ ] T033 - `ranking.onExamCompleted` handler: award points + recompute tier atomically
  (ADR-007), idempotent qua `processed_events`.
- [ ] T034 - Remove obsolete waiver `exams -> ranking`.
- [ ] T035 - Test: outbox row atomic with attempt result (`test/events/outbox-atomicity.spec.ts`).
- [ ] T036 - Test: crash giữa write & dispatch -> exactly-once
  (`test/events/dispatch-crash.e2e-spec.ts`).
- [ ] T037 - Test: `eventId` redelivery deduped (`test/events/dedup.spec.ts`).

**Dependencies:** QB-2 (CLS).

---

## QB-6 - US4: Idempotent commands + end-to-end correlation

- **Issue type:** Story · **Priority:** Medium · **Epic:** QB-Epic
- **Estimate:** 8 pts · **Labels:** `extraction-readiness`, `reliability`

**Description**

State-changing commands trở thành safely retryable qua `Idempotency-Key`; correlation id
được stamp vào emitted events và logs.

**Acceptance criteria (SC-004, SC-006)**

- Cùng `Idempotency-Key` hai lần -> effect applied once, identical response; cùng key +
  different body -> 409.
- `correlationId` của một request identical across request log, dispatcher, handler, và
  emitted event payload.

**Tasks**

- [ ] T038 - `idempotency_keys` schema (unique `{key,route}` + TTL trên `createdAt`).
- [ ] T039 - `IdempotencyStore` (`in-progress` -> `completed` với `responseSnapshot`;
  `requestHash` reuse detection).
- [ ] T040 - `IdempotencyInterceptor` (replay on completed; 409 on in-progress/hash
  mismatch); wire `IdempotencyModule`.
- [ ] T041 - Apply cho designated critical commands (exam submit / ranking-affecting) qua
  config required-routes.
- [ ] T042 - Stamp `correlationId` trên mọi emitted event + handler logs (verify
  Foundational wiring).
- [ ] T043 - Test: duplicate key -> one effect + identical response; hash mismatch -> 409
  (`test/idempotency/idempotency.e2e-spec.ts`).
- [ ] T044 - Test: correlation id identical across request/dispatcher/handler/event
  (`test/events/correlation-propagation.spec.ts`).

**Dependencies:** QB-2 (CLS); reuse QB-5 `processed_events` cho consumer dedup.

---

## QB-7 - US5: Gateway-ready edge + frozen contracts

- **Issue type:** Story · **Priority:** Medium · **Epic:** QB-Epic
- **Estimate:** 5 pts · **Labels:** `extraction-readiness`, `contract-first`

**Description**

Freeze external contracts (verify no client-visible change) và giữ edge cross-cutting
concerns centralized để real API gateway có thể đứng trước transparent về sau.

**Acceptance criteria (SC-003)**

- Contract-snapshot test (OpenAPI + Socket.IO catalog) diff rỗng; đổi endpoint shape làm
  test fail cho tới khi golden intentionally updated.
- Edge concerns (validation, response envelope, error format, guards, throttler,
  request-id) confirmed centralized.

**Tasks**

- [ ] T045 - Generate OpenAPI golden snapshot
  (`test/contract/__snapshots__/openapi.golden.json`).
- [ ] T046 - Author Socket.IO event catalog golden (`test/contract/socket-events.catalog.md`).
- [ ] T047 - Contract-snapshot test (`openapi.contract.spec.ts` +
  `socket-events.contract.spec.ts`) wired tới `test:contract`.
- [ ] T048 - Audit + document gateway-ready edge (`backend/docs/edge-architecture.md`).

**Dependencies:** QB-1. **Independent** với QB-2/4/5/6 (có thể run parallel với QB-3).

---

## QB-8 - Polish & cross-cutting

- **Issue type:** Story · **Priority:** Low · **Epic:** QB-Epic
- **Estimate:** 5 pts · **Labels:** `extraction-readiness`, `polish`

**Description**

Burn down waivers, thêm ops signals, verify guardrails, prove extraction cost, và chạy full
validation.

**Acceptance criteria (SC-007, SC-008, FR-017)**

- Boundary waivers ở zero (hoặc documented, justified residue).
- Coverage trên touched modules >= pre-refactor baseline.
- Constitution §II preserved (strict TS, runtime validation) với type-check trong gate.
- Documented extraction dry-run cho thấy một seam extractable như config + data move
  (days, not weeks).
- Full quickstart + regression gate green.

**Tasks**

- [ ] T049 - Roll out `public-api.ts` consumption; burn down waivers to zero.
- [ ] T050 - Outbox ops signals: Prometheus metrics + alert cho `failed`/aged-`pending`.
- [ ] T051 - Verify coverage >= baseline (SC-008); record before/after trong PR.
- [ ] T052 - Update docs: SAD §3.1 status (correlation done, outbox/dispatcher + pilot
  delivered) trong `q-broker-docs/{en,vi}`; refresh `backend/README.md`.
- [ ] T053 - Verify Constitution §II preserved (FR-017): tsconfig strictness, no new
  `any`, DTO validation, type-check trong gate.
- [ ] T054 - Extraction dry-run của một seam -> `backend/docs/extraction-dry-run.md`
  (SC-007).
- [ ] T055 - Run full [quickstart.md](./quickstart.md) end-to-end; regression gate
  (`lint` + `type-check` + `test` + `boundaries` + `test:contract`) green.

**Dependencies:** all stories (final phase).

---

## Suggested board order

1. **QB-1** (Setup) -> sau đó **QB-3 (MVP)** và **QB-7** parallel.
2. **QB-2** (CLS) unblock **QB-5 (pilot)** và **QB-6**.
3. **QB-4** sau QB-3. **QB-8** cuối cùng.

| Ticket | Story | Priority | Pts | Depends on |
|--------|-------|----------|-----|------------|
| QB-1 | Setup & tooling | High | 3 | - |
| QB-2 | Foundational (CLS) | High | 5 | QB-1 |
| QB-3 | US1 Module boundaries (MVP) | Highest | 8 | QB-1 |
| QB-4 | US2 Data ownership | High | 8 | QB-3 |
| QB-5 | US3 Events + outbox (pilot) | High | 13 | QB-2 |
| QB-6 | US4 Idempotency + correlation | Medium | 8 | QB-2 (QB-5) |
| QB-7 | US5 Contract freeze + edge | Medium | 5 | QB-1 |
| QB-8 | Polish & cross-cutting | Low | 5 | all |

_Total: ~55 pts across 8 stories under 1 epic._

