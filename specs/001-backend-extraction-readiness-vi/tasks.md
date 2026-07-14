---
description: "Task list - Backend Extraction-Readiness Refactor"
---

# Tasks: Backend Extraction-Readiness Refactor

**Input**: Design documents tá»« `specs/001-backend-extraction-readiness/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED - spec yÃªu cáº§u rÃµ (FR-018) vÃ  Constitution Â§IV báº¯t buá»™c
(boundary gate, outbox atomicity, idempotency, contract snapshot).

**Scope**: Chá»‰ submodule `backend`. Behavior-preserving; khÃ´ng Ä‘á»•i external contract;
khÃ´ng broker/gateway/DB-split (FR-019). Má»i path náº±m dÆ°á»›i `backend/`.

## Format: `[ID] [P?] [Story?] Description`

- **[P]** = cÃ³ thá»ƒ parallelize (khÃ¡c files, khÃ´ng cÃ³ dependency chÆ°a xong).
- **[US#]** = user story mÃ  task thuá»™c vá» (Setup/Foundational/Polish khÃ´ng cÃ³ label).

---

## Phase 1: Setup (project initialization)

- [X] T001 ThÃªm dev dependency `dependency-cruiser` vÃ  runtime dependency `nestjs-cls`
  trong `backend/package.json` (npm; khÃ´ng mix lockfile).
- [X] T002 [P] ThÃªm npm scripts `boundaries` (cháº¡y dependency-cruiser) vÃ  `test:contract`
  (cháº¡y contract-snapshot suite) trong `backend/package.json`; wire cáº£ hai vÃ o CI merge
  gate cÃ¹ng `lint`, **`type-check`** (`tsc --noEmit`/`nest build`), vÃ  `test`
  (Constitution Â§V).
- [X] T003 [P] ThÃªm typed config namespaces `backend/src/config/outbox.config.ts`
  (poll interval, max attempts, retention) vÃ 
  `backend/src/config/idempotency.config.ts` (TTL, required-routes list); register chÃºng
  trong `backend/src/config/index.ts`.
- [X] T004 [P] Táº¡o empty module folders/barrels scaffolding:
  `backend/src/common/cls/`, `backend/src/common/events/`,
  `backend/src/common/idempotency/`, vÃ  `backend/test/contract/`.

**Checkpoint**: deps Ä‘Ã£ install, scripts cháº¡y Ä‘Æ°á»£c (no-op), config namespaces load.

---

## Phase 2: Foundational (blocking prerequisites cho US3 & US4)

**Purpose**: correlation context dÃ¹ng chung bá»Ÿi domain events (US3) vÃ 
idempotency/observability (US4). US1/US5 KHÃ”NG phá»¥ thuá»™c phase nÃ y.

- [X] T005 Táº¡o CLS module `backend/src/common/cls/cls.module.ts` dÃ¹ng `nestjs-cls`,
  registered globally trong `backend/src/app.module.ts`.
- [X] T006 Seed CLS `correlationId` tá»« `x-request-id` hiá»‡n cÃ³ trong
  `backend/src/common/middleware/request-id.middleware.ts` (extend middleware Ä‘á»ƒ write
  vÃ o CLS; giá»¯ nguyÃªn header behavior).
- [X] T007 [P] ThÃªm `correlationId` accessor `backend/src/common/cls/correlation.ts`
  (read-only helper trÃªn CLS).
- [X] T008 Include `correlationId` trong Winston log format á»Ÿ `backend/src/common/logger/`
  (pull tá»« CLS; no-op khi absent).
- [X] T009 [P] Test: correlation id cÃ³ máº·t trong logs vÃ  stable trong má»™t request táº¡i
  `backend/test/common/correlation.spec.ts`.

**Checkpoint**: má»i request mang má»™t correlation id xuyÃªn services vÃ  logs.

---

## Phase 3: User Story 1 - Enforced module boundaries (Priority: P1) MVP

**Goal**: cross-module coupling Ä‘Æ°á»£c cháº·n tá»± Ä‘á»™ng; modules chá»‰ tÆ°Æ¡ng tÃ¡c qua
`public-api.ts`.

**Independent test**: plant deep import vÃ o repository/schema cá»§a module khÃ¡c ->
`npm run boundaries` FAILS vÃ  chá»‰ rÃµ import; route qua `public-api.ts` -> passes. (SC-001)

- [X] T010 [US1] Author `backend/.dependency-cruiser.js`: cáº¥m imports cháº¡m vÃ o
  `src/modules/*/` internals tá»« module khÃ¡c; chá»‰ allow
  `src/modules/*/public-api.ts`; allow `src/common/*`; include explicit, commented
  **waiver allow-list** array. (Xem `contracts/module-public-api.md`.)
- [X] T011 [P] [US1] ThÃªm ESLint `no-restricted-imports` (editor-time feedback mirror
  boundary rule) trong `backend/eslint.config.mjs`.
- [X] T012 [US1] Cháº¡y gate má»™t láº§n, inventory TOÃ€N Bá»˜ cross-module violations hiá»‡n táº¡i
  vÃ o `backend/.dependency-cruiser.js` waivers vá»›i má»™t dÃ²ng justification má»—i violation
  (baseline; Ä‘á»ƒ burn down).
- [X] T013 [P] [US1] Táº¡o `public-api.ts` cho pilot modules trÆ°á»›c:
  `backend/src/modules/exams/public-api.ts`, `backend/src/modules/ranking/public-api.ts`
  (chá»‰ export service interface(s) + shared DTOs/event types).
- [X] T014 [P] [US1] Táº¡o `public-api.ts` cho 22 module cÃ²n láº¡i dÆ°á»›i
  `backend/src/modules/*/public-api.ts` (chá»‰ export public surface; internals khÃ´ng export).
- [X] T015 [US1] Chuyá»ƒn existing cross-module imports sang consume `public-api.ts` á»Ÿ nÆ¡i
  dá»… lÃ m; pháº§n non-trivial giá»¯ waived (sáº½ burn down trong US2/US3).
- [X] T016 [US1] Test: boundary gate pass clean VÃ€ má»™t planted deep import fail -
  `backend/test/architecture/boundaries.spec.ts` (invoke gate; assert exit code).

**Checkpoint (MVP)**: `npm run boundaries` green trong CI vÃ  block deep imports má»›i.

---

## Phase 4: User Story 2 - Repository-encapsulated data, single-owner collections (Priority: P2)

**Goal**: má»i DB access qua repository cá»§a owning module; má»—i collection cÃ³ Ä‘Ãºng má»™t owner.

**Independent test**: khÃ´ng controller/foreign module nÃ o import schema/model cá»§a module
khÃ¡c; committed ownership map liá»‡t kÃª Ä‘Ãºng má»™t owner cho má»—i collection. (SC-002)

**Depends on**: US1 (boundary gate tá»“n táº¡i Ä‘á»ƒ enforce).

- [X] T017 [US2] Commit authoritative collection-ownership map vÃ o
  `backend/docs/collection-ownership.md` tá»« [data-model.md Â§5](./data-model.md); resolve
  má»i **TBD** (users/questions/notifications/registration/admin-auth) báº±ng cÃ¡ch inspect
  schema registration cá»§a tá»«ng schema.
- [X] T018 [US2] Extend `backend/.dependency-cruiser.js` vá»›i rule cáº¥m báº¥t ká»³ module nÃ o
  import `*.schema.ts`/Mongoose model cá»§a module khÃ¡c (schemas lÃ  module-private).
- [X] T019 [P] [US2] Audit direct foreign-model/schema access (controllers hoáº·c foreign
  modules) trÃªn `backend/src/modules/**`; list offenders trong PR description.
- [X] T020 [US2] Refactor tá»«ng offender Ä‘á»ƒ Ä‘i qua `public-api.ts` cá»§a owner (hoáº·c defer
  sang domain event náº¿u read cÃ³ thá»ƒ thÃ nh event-driven), Ä‘á»“ng thá»i remove waiver cá»§a nÃ³.
- [X] T021 [P] [US2] Äáº£m báº£o má»—i module Ä‘á»c/ghi CHá»ˆ collection cá»§a chÃ­nh nÃ³ qua
  `repositories/` layer (khÃ´ng model access tá»« controllers); fix violations táº¡i chá»—.
- [X] T022 [US2] Test: `backend/test/architecture/data-ownership.spec.ts` assert
  (a) khÃ´ng foreign schema imports, (b) má»i collection trong map cÃ³ Ä‘Ãºng má»™t owner.

**Checkpoint**: single-owner data confirmed; foreign schema access impossible.

---

## Phase 5: User Story 3 - Domain events + transactional outbox - PILOT (Priority: P3)

**Goal**: meaningful state changes emit domain events Ä‘Æ°á»£c ghi atomic vÃ o outbox vÃ 
delivered in-process, broker-agnostic.

**Independent test**: complete má»™t mock exam -> má»™t `ExamCompleted` outbox row trong cÃ¹ng
txn vá»›i attempt result -> dispatcher delivers -> ranking awards points/tier; crash giá»¯a
write vÃ  dispatch -> exactly-once on restart. (SC-005)

**Depends on**: Foundational (CLS).

> **Scope note (FR-008):** chá»‰ pilot event **`ExamCompleted`** ship trong feature nÃ y.
> CÃ¡c cataloged events khÃ¡c trong [`contracts/domain-events.md`](./contracts/domain-events.md)
> (`AnswerAnsweredWrong`, `LessonCompleted`, `PracticeCompleted`, `PointsAwarded`,
> `TierChanged`) Ä‘Æ°á»£c **define nhÆ°ng defer** tá»›i incremental rollout - machinery Ä‘Æ°á»£c build
> á»Ÿ Ä‘Ã¢y (T023-T030) giÃºp má»—i event sau nÃ y lÃ  má»™t add nhá», nhÆ°ng chÃºng cá»‘ Ã½ KHÃ”NG náº±m trong
> task hiá»‡n táº¡i.

### Platform machinery (common/events)

- [X] T023 [P] [US3] Define `DomainEvent` envelope type trong
  `backend/src/common/events/domain-event.ts` (eventId, type, occurredAt, aggregateType,
  aggregateId, correlationId, version, payload) theo [data-model.md Â§1](./data-model.md).
- [X] T024 [P] [US3] Táº¡o `outbox` schema
  `backend/src/common/events/schemas/outbox.schema.ts` vá»›i indexes `{status,occurredAt}`
  vÃ  unique `{eventId}` (data-model Â§2).
- [X] T025 [P] [US3] Táº¡o `processed_events` schema
  `backend/src/common/events/schemas/processed-event.schema.ts` vá»›i unique
  `{handler,eventId}` (data-model Â§3).
- [X] T026 [US3] Implement `OutboxWriter` trong
  `backend/src/common/events/outbox-writer.ts` - ghi má»™t event row **bÃªn trong
  caller-provided `session.withTransaction`**, stamp `correlationId` tá»« CLS.
- [X] T027 [US3] Define broker-agnostic `EventRelay` port
  `backend/src/common/events/event-relay.port.ts` vÃ  `InProcessRelay`
  `backend/src/common/events/in-process-relay.ts` dispatch tá»›i handler registry.
- [X] T028 [US3] Implement handler registry
  `backend/src/common/events/event-handler.registry.ts` (register `{type -> handler[]}`;
  má»—i handler cÃ³ stable id Ä‘á»ƒ dedup).
- [X] T029 [US3] Implement `@nestjs/schedule`-driven `OutboxDispatcher` trong
  `backend/src/common/events/outbox-dispatcher.service.ts` - scan `pending`, deliver qua
  relay, record `processed_events` (dedup), mark `dispatched`/`attempts++`/`failed`.
- [X] T030 [US3] Wire `EventsModule` `backend/src/common/events/events.module.ts` vÃ 
  register trong `app.module.ts`.

### Pilot vertical slice (exams -> ranking)

- [X] T031 [P] [US3] Define `ExamCompleted` event + payload trong
  `backend/src/modules/exams/events/exam-completed.event.ts` (theo
  `contracts/domain-events.md`); export type tá»« `exams/public-api.ts`.
- [X] T032 [US3] Trong `backend/src/modules/exams/services/exam.service.ts`, wrap
  attempt-result persistence trong má»™t transaction vÃ  emit `ExamCompleted` qua
  `OutboxWriter` trong cÃ¹ng transaction Ä‘Ã³; **remove** direct `RankingService`
  import/`awardPoints()` call vÃ  `RankingModule` import trong `exams.module.ts`.
- [X] T033 [US3] ThÃªm handler `ranking.onExamCompleted`
  `backend/src/modules/ranking/events/on-exam-completed.handler.ts` - awards points +
  recomputes tier atomically (ADR-007), idempotent qua `processed_events`; register nÃ³ vá»›i
  handler registry.
- [X] T034 [US3] Update `backend/.dependency-cruiser.js` Ä‘á»ƒ remove waiver
  `exams -> ranking` Ä‘Ã£ obsolete (chá»©ng minh coupling Ä‘Ã£ gone).

### Tests

- [X] T035 [P] [US3] Test: outbox row Ä‘Æ°á»£c ghi trong CÃ™NG transaction vá»›i attempt result
  (rollback -> khÃ´ng cÃ¡i nÃ o persist) trong `backend/test/events/outbox-atomicity.spec.ts`.
- [X] T036 [P] [US3] Test: at-least-once + exactly-once effect - simulate crash giá»¯a write
  vÃ  dispatch; khi restart event deliver once, points khÃ´ng double-applied -
  `backend/test/events/dispatch-crash.e2e-spec.ts`.
- [X] T037 [P] [US3] Test: redelivery cá»§a cÃ¹ng `eventId` Ä‘Æ°á»£c dedup bá»Ÿi
  `processed_events` trong `backend/test/events/dedup.spec.ts`.

**Checkpoint**: Exam -> points/tier cháº¡y fully event-driven; khÃ´ng cÃ²n `exams -> ranking`
import.

---

## Phase 6: User Story 4 - Idempotent commands + end-to-end correlation (Priority: P4)

**Goal**: state-changing commands retry an toÃ n; correlation id flow vÃ o events + logs.

**Independent test**: POST má»™t command hai láº§n vá»›i cÃ¹ng `Idempotency-Key` -> effect apply
má»™t láº§n, response identical; emitted event vÃ  logs share má»™t `correlationId`. (SC-004,
SC-006)

**Depends on**: Foundational (CLS); reuse `processed_events` cá»§a US3 cho consumer dedup.

- [X] T038 [P] [US4] Táº¡o `idempotency_keys` schema
  `backend/src/common/idempotency/schemas/idempotency-key.schema.ts` vá»›i unique
  `{key,route}` vÃ  TTL trÃªn `createdAt` (data-model Â§4).
- [X] T039 [US4] Implement `IdempotencyStore`
  `backend/src/common/idempotency/idempotency.store.ts` (insert `in-progress` -> complete
  vá»›i `responseSnapshot`; detect reuse qua `requestHash`).
- [X] T040 [US4] Implement `IdempotencyInterceptor`
  `backend/src/common/idempotency/idempotency.interceptor.ts` - Ä‘á»c `Idempotency-Key`,
  replay stored response khi `completed`, 409 khi in-progress / hash-mismatch; wire
  `IdempotencyModule` vÃ o `app.module.ts`.
- [X] T041 [US4] Apply idempotency cho designated critical state-changing commands (báº¯t
  Ä‘áº§u vá»›i exam submit / báº¥t ká»³ ranking-affecting command nÃ o) qua configured
  required-routes list tá»« `idempotency.config.ts`.
- [X] T042 [US4] Äáº£m báº£o `correlationId` Ä‘Æ°á»£c stamp trÃªn má»i emitted `DomainEvent` (qua
  `OutboxWriter`, tá»« CLS) vÃ  cÃ³ máº·t trong handler logs - verify wiring tá»« Foundational
  (T005-T008).
- [X] T043 [P] [US4] Test: duplicate command vá»›i cÃ¹ng key apply effect má»™t láº§n + identical
  response; `requestHash` khÃ¡c cho cÃ¹ng key -> 409 -
  `backend/test/idempotency/idempotency.e2e-spec.ts`.
- [X] T044 [P] [US4] Test: `correlationId` cá»§a má»™t request identical qua request log,
  dispatcher, handler, vÃ  event payload -
  `backend/test/events/correlation-propagation.spec.ts`.

**Checkpoint**: retries safe; requests traceable end-to-end.

---

## Phase 7: User Story 5 - Gateway/BFF-ready edge, frozen contracts (Priority: P5)

**Goal**: external contracts unchanged; edge concerns centralized vÃ  gateway-frontable.

**Independent test**: contract-snapshot diff rá»—ng; Ä‘á»•i shape cá»§a má»™t endpoint lÃ m test fail
cho tá»›i khi golden Ä‘Æ°á»£c update cÃ³ chá»§ Ä‘Ã­ch. (SC-003)

**Depends on**: Chá»‰ Setup (Ä‘á»™c láº­p vá»›i US2-US4).

- [X] T045 [P] [US5] Generate OpenAPI golden snapshot tá»« Swagger document hiá»‡n cÃ³ vÃ o
  `backend/test/contract/__snapshots__/openapi.golden.json` (xem
  `contracts/external-contract-snapshot.md`).
- [X] T046 [P] [US5] Author Socket.IO event catalog golden
  `backend/test/contract/socket-events.catalog.md` (names + payload shapes) tá»«
  `notifications`/WS gateways.
- [X] T047 [US5] Implement contract-snapshot test
  `backend/test/contract/openapi.contract.spec.ts` +
  `socket-events.contract.spec.ts` (diff current vs golden; fail on change) wired tá»›i
  `npm run test:contract`.
- [X] T048 [US5] Audit edge concerns (ValidationPipe, ResponseInterceptor,
  GlobalExceptionFilter, auth guards, SecurityThrottlerGuard, request-id) váº«n centralized
  táº¡i edge (khÃ´ng per-module); document gateway-ready edge trong
  `backend/docs/edge-architecture.md`.

**Checkpoint**: contracts provably frozen; edge cÃ³ hÃ¬nh dáº¡ng gateway.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T049 [P] Roll out `public-api.ts` consumption everywhere vÃ  burn down remaining
  `.dependency-cruiser.js` waivers vá» zero (hoáº·c residue documented, justified).
- [X] T050 [P] ThÃªm outbox ops signals: Prometheus metrics + alert cho `failed`/aged-
  `pending` rows trong `backend/src/common/monitoring/`.
- [X] T051 [P] Verify test coverage trÃªn touched modules lÃ  >= pre-refactor baseline
  (SC-008); record before/after trong PR.
- [X] T052 [P] Update docs: mark SAD Â§3.1 correlation-id done vÃ  note outbox/dispatcher +
  Exam -> ranking pilot delivered trong `q-broker-docs/{en,vi}/architecture/sad.md`;
  refresh `backend/README.md`.
- [X] T053 [P] Verify Constitution Â§II Ä‘Æ°á»£c preserve (FR-017): `tsconfig` strictness
  unchanged, khÃ´ng cÃ³ `any` má»›i á»Ÿ boundaries, DTO/`class-validator` váº«n applied á»Ÿ edge, vÃ 
  confirm `type-check` (`tsc --noEmit`/`nest build`) lÃ  má»™t pháº§n cá»§a CI gate.
- [X] T054 Perform vÃ  document má»™t **extraction dry-run** cá»§a má»™t seam (Notification,
  Media, hoáº·c `ranking`) chá»©ng minh scope chá»‰ lÃ  configuration + data movement vá»›i
  **khÃ´ng business-logic rewrite**; record effort estimate trong
  `backend/docs/extraction-dry-run.md` (SC-007).
- [X] T055 Cháº¡y full [quickstart.md](./quickstart.md) validation end-to-end; confirm cáº£
  nÄƒm story checkpoints vÃ  regression gate (`lint` + `type-check` + `test` +
  `boundaries` + `test:contract`) Ä‘á»u green.

---

## Dependencies & Execution Order

```text
Setup (P1) -----------------------------> US5 (P5) [independent]
       |
       +-> US1 (P1, MVP) -> US2 (P2)
       |
       +-> Foundational (P2: CLS) -> US3 (P3, pilot)
                                  -> US4 (P4) [US4 reuses US3 processed_events for consumer dedup]

All stories -----------------------------------------------> Polish (P8)
```

- **US1** chá»‰ cáº§n Setup -> nÃ³ lÃ  **MVP**.
- **US2** phá»¥ thuá»™c US1 (gate enforce ownership).
- **US3** vÃ  **US4** phá»¥ thuá»™c Foundational (CLS); consumer-dedup cá»§a US4 reuse
  `processed_events` cá»§a US3 (lÃ m US3 trÆ°á»›c, hoáº·c stub collection).
- **US5** Ä‘á»™c láº­p (chá»‰ cáº§n Setup) - cÃ³ thá»ƒ cháº¡y parallel vá»›i US1/US2.

## Parallel Opportunities

- **Cross-story parallel**: US1 (boundaries) vÃ  US5 (contract freeze) cÃ³ thá»ƒ tiáº¿n hÃ nh
  Ä‘á»“ng thá»i.
- **Within Setup**: T002, T003, T004 lÃ  `[P]`.
- **Within US1**: T013/T014 (`public-api.ts` files) vÃ  T011 lÃ  `[P]`.
- **Within US3**: schemas/envelope T023-T025 `[P]`; tests T035-T037 `[P]`.
- **Within US4**: T038 vÃ  tests T043/T044 `[P]`.
- **Polish**: T049-T053 `[P]` (T054 dry-run vÃ  T055 final validation cháº¡y sequential/last).

## Implementation Strategy

- **MVP = US1 (P1)**: ship boundary gate + `public-api.ts` trÆ°á»›c - nÃ³ cháº·n coupling má»›i
  ngay láº­p tá»©c trong khi pháº§n cÃ²n láº¡i tiáº¿p tá»¥c, vÃ  tá»± nÃ³ Ä‘Ã£ cÃ³ giÃ¡ trá»‹.
- **Sau Ä‘Ã³ lÃ  pilot (US3)** trÃªn Exam -> ranking Ä‘á»ƒ chá»©ng minh event/outbox pattern
  end-to-end trÆ°á»›c khi rollout events cho cÃ¡c flows khÃ¡c.
- **Incremental**: US2 harden data ownership; US4 thÃªm idempotency/correlation; US5 freeze
  contracts; Polish burn down waivers vÃ  thÃªm ops signals. Má»—i phase lÃ  má»™t increment cÃ³
  thá»ƒ test Ä‘á»™c láº­p (xem Independent test theo tá»«ng phase + `quickstart.md`).

---

## Phase 9: Convergence

- [X] T056 CRITICAL Harden boundary detection so type-only / path-alias foreign schema
  imports are visible to the gate (dependency-cruiser tsConfig/paths, complementary
  ESLint or architecture grep test) and new deep imports still fail CI per FR-003,
  FR-005, SC-001 (partial)
- [X] T057 Remove residual foreign schema imports in
  `src/modules/auth/services/auth-token.service.ts`,
  `src/modules/admin-auth/services/admin-auth.service.ts`, and
  `src/modules/wrong-questions/services/wrong-questions.service.ts`; expose needed types
  via owner `public-api.ts` instead per FR-005, US2/AC1 (partial)
- [X] T058 Extend `test/architecture/data-ownership.spec.ts` to assert (a) zero live
  foreign schema imports under `src/modules/**` (including absolute `src/modules/*/schemas`)
  and (b) every collection in `docs/collection-ownership.md` has exactly one owning module
  per T022, SC-002 (partial)
- [X] T059 Perform and document an extraction dry-run of one seam (`ranking`, Notification,
  or Media) with effort estimate showing scope is configuration + data movement without
  business-logic rewrite in `docs/extraction-dry-run.md` per SC-007, T054 (partial)
- [X] T060 Refresh stale extraction-readiness docs
  (`docs/collection-ownership.md`, `docs/edge-architecture.md`,
  `docs/extraction-readiness-audit.md`) to match zero known-violations / green
  `npm run boundaries` state per FR-004 (partial)
- [X] T061 Update `README.md` with extraction-readiness status (outbox, boundaries,
  Examâ†’ranking pilot); update SAD Â§3.1 notes if docs are available otherwise document the
  absence of `q-broker-docs` in-repo per T052 (missing)
- [X] T062 Run and record full quickstart regression gate (`lint`, `type-check`, `test`,
  `test:architecture`, `test:events`, `test:idempotency`, `boundaries`, `test:contract`,
  `build`) end-to-end per T055, SC-003 (partial)

### Regression gate record (2026-07-14)

```text
npm run lint              PASS (0 errors; same-module absolute-import ESLint warnings)
npm run type-check        PASS
npm test                  PASS (11 suites / 56 tests)
npm run test:architecture PASS
npm run test:events       PASS
npm run test:idempotency  PASS
npm run boundaries        PASS (tsPreCompilationDeps enabled; known-violations = [])
npm run test:contract     PASS
npm run build             PASS
```

