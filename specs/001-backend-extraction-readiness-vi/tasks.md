---
description: "Task list - Backend Extraction-Readiness Refactor"
---

# Tasks: Backend Extraction-Readiness Refactor

**Input**: Design documents từ `specs/001-backend-extraction-readiness/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: INCLUDED - spec yêu cầu rõ (FR-018) và Constitution §IV bắt buộc
(boundary gate, outbox atomicity, idempotency, contract snapshot).

**Scope**: Chỉ submodule `backend`. Behavior-preserving; không đổi external contract;
không broker/gateway/DB-split (FR-019). Mọi path nằm dưới `backend/`.

## Format: `[ID] [P?] [Story?] Description`

- **[P]** = có thể parallelize (khác files, không có dependency chưa xong).
- **[US#]** = user story mà task thuộc về (Setup/Foundational/Polish không có label).

---

## Phase 1: Setup (project initialization)

- [ ] T001 Thêm dev dependency `dependency-cruiser` và runtime dependency `nestjs-cls`
  trong `backend/package.json` (npm; không mix lockfile).
- [ ] T002 [P] Thêm npm scripts `boundaries` (chạy dependency-cruiser) và `test:contract`
  (chạy contract-snapshot suite) trong `backend/package.json`; wire cả hai vào CI merge
  gate cùng `lint`, **`type-check`** (`tsc --noEmit`/`nest build`), và `test`
  (Constitution §V).
- [ ] T003 [P] Thêm typed config namespaces `backend/src/config/outbox.config.ts`
  (poll interval, max attempts, retention) và
  `backend/src/config/idempotency.config.ts` (TTL, required-routes list); register chúng
  trong `backend/src/config/index.ts`.
- [ ] T004 [P] Tạo empty module folders/barrels scaffolding:
  `backend/src/common/cls/`, `backend/src/common/events/`,
  `backend/src/common/idempotency/`, và `backend/test/contract/`.

**Checkpoint**: deps đã install, scripts chạy được (no-op), config namespaces load.

---

## Phase 2: Foundational (blocking prerequisites cho US3 & US4)

**Purpose**: correlation context dùng chung bởi domain events (US3) và
idempotency/observability (US4). US1/US5 KHÔNG phụ thuộc phase này.

- [ ] T005 Tạo CLS module `backend/src/common/cls/cls.module.ts` dùng `nestjs-cls`,
  registered globally trong `backend/src/app.module.ts`.
- [ ] T006 Seed CLS `correlationId` từ `x-request-id` hiện có trong
  `backend/src/common/middleware/request-id.middleware.ts` (extend middleware để write
  vào CLS; giữ nguyên header behavior).
- [ ] T007 [P] Thêm `correlationId` accessor `backend/src/common/cls/correlation.ts`
  (read-only helper trên CLS).
- [ ] T008 Include `correlationId` trong Winston log format ở `backend/src/common/logger/`
  (pull từ CLS; no-op khi absent).
- [ ] T009 [P] Test: correlation id có mặt trong logs và stable trong một request tại
  `backend/test/common/correlation.spec.ts`.

**Checkpoint**: mọi request mang một correlation id xuyên services và logs.

---

## Phase 3: User Story 1 - Enforced module boundaries (Priority: P1) MVP

**Goal**: cross-module coupling được chặn tự động; modules chỉ tương tác qua
`public-api.ts`.

**Independent test**: plant deep import vào repository/schema của module khác ->
`npm run boundaries` FAILS và chỉ rõ import; route qua `public-api.ts` -> passes. (SC-001)

- [ ] T010 [US1] Author `backend/.dependency-cruiser.js`: cấm imports chạm vào
  `src/modules/*/` internals từ module khác; chỉ allow
  `src/modules/*/public-api.ts`; allow `src/common/*`; include explicit, commented
  **waiver allow-list** array. (Xem `contracts/module-public-api.md`.)
- [ ] T011 [P] [US1] Thêm ESLint `no-restricted-imports` (editor-time feedback mirror
  boundary rule) trong `backend/eslint.config.mjs`.
- [ ] T012 [US1] Chạy gate một lần, inventory TOÀN BỘ cross-module violations hiện tại
  vào `backend/.dependency-cruiser.js` waivers với một dòng justification mỗi violation
  (baseline; để burn down).
- [ ] T013 [P] [US1] Tạo `public-api.ts` cho pilot modules trước:
  `backend/src/modules/exams/public-api.ts`, `backend/src/modules/ranking/public-api.ts`
  (chỉ export service interface(s) + shared DTOs/event types).
- [ ] T014 [P] [US1] Tạo `public-api.ts` cho 22 module còn lại dưới
  `backend/src/modules/*/public-api.ts` (chỉ export public surface; internals không export).
- [ ] T015 [US1] Chuyển existing cross-module imports sang consume `public-api.ts` ở nơi
  dễ làm; phần non-trivial giữ waived (sẽ burn down trong US2/US3).
- [ ] T016 [US1] Test: boundary gate pass clean VÀ một planted deep import fail -
  `backend/test/architecture/boundaries.spec.ts` (invoke gate; assert exit code).

**Checkpoint (MVP)**: `npm run boundaries` green trong CI và block deep imports mới.

---

## Phase 4: User Story 2 - Repository-encapsulated data, single-owner collections (Priority: P2)

**Goal**: mọi DB access qua repository của owning module; mỗi collection có đúng một owner.

**Independent test**: không controller/foreign module nào import schema/model của module
khác; committed ownership map liệt kê đúng một owner cho mỗi collection. (SC-002)

**Depends on**: US1 (boundary gate tồn tại để enforce).

- [ ] T017 [US2] Commit authoritative collection-ownership map vào
  `backend/docs/collection-ownership.md` từ [data-model.md §5](./data-model.md); resolve
  mọi **TBD** (users/questions/notifications/registration/admin-auth) bằng cách inspect
  schema registration của từng schema.
- [ ] T018 [US2] Extend `backend/.dependency-cruiser.js` với rule cấm bất kỳ module nào
  import `*.schema.ts`/Mongoose model của module khác (schemas là module-private).
- [ ] T019 [P] [US2] Audit direct foreign-model/schema access (controllers hoặc foreign
  modules) trên `backend/src/modules/**`; list offenders trong PR description.
- [ ] T020 [US2] Refactor từng offender để đi qua `public-api.ts` của owner (hoặc defer
  sang domain event nếu read có thể thành event-driven), đồng thời remove waiver của nó.
- [ ] T021 [P] [US2] Đảm bảo mỗi module đọc/ghi CHỈ collection của chính nó qua
  `repositories/` layer (không model access từ controllers); fix violations tại chỗ.
- [ ] T022 [US2] Test: `backend/test/architecture/data-ownership.spec.ts` assert
  (a) không foreign schema imports, (b) mọi collection trong map có đúng một owner.

**Checkpoint**: single-owner data confirmed; foreign schema access impossible.

---

## Phase 5: User Story 3 - Domain events + transactional outbox - PILOT (Priority: P3)

**Goal**: meaningful state changes emit domain events được ghi atomic vào outbox và
delivered in-process, broker-agnostic.

**Independent test**: complete một mock exam -> một `ExamCompleted` outbox row trong cùng
txn với attempt result -> dispatcher delivers -> ranking awards points/tier; crash giữa
write và dispatch -> exactly-once on restart. (SC-005)

**Depends on**: Foundational (CLS).

> **Scope note (FR-008):** chỉ pilot event **`ExamCompleted`** ship trong feature này.
> Các cataloged events khác trong [`contracts/domain-events.md`](./contracts/domain-events.md)
> (`AnswerAnsweredWrong`, `LessonCompleted`, `PracticeCompleted`, `PointsAwarded`,
> `TierChanged`) được **define nhưng defer** tới incremental rollout - machinery được build
> ở đây (T023-T030) giúp mỗi event sau này là một add nhỏ, nhưng chúng cố ý KHÔNG nằm trong
> task hiện tại.

### Platform machinery (common/events)

- [ ] T023 [P] [US3] Define `DomainEvent` envelope type trong
  `backend/src/common/events/domain-event.ts` (eventId, type, occurredAt, aggregateType,
  aggregateId, correlationId, version, payload) theo [data-model.md §1](./data-model.md).
- [ ] T024 [P] [US3] Tạo `outbox` schema
  `backend/src/common/events/schemas/outbox.schema.ts` với indexes `{status,occurredAt}`
  và unique `{eventId}` (data-model §2).
- [ ] T025 [P] [US3] Tạo `processed_events` schema
  `backend/src/common/events/schemas/processed-event.schema.ts` với unique
  `{handler,eventId}` (data-model §3).
- [ ] T026 [US3] Implement `OutboxWriter` trong
  `backend/src/common/events/outbox-writer.ts` - ghi một event row **bên trong
  caller-provided `session.withTransaction`**, stamp `correlationId` từ CLS.
- [ ] T027 [US3] Define broker-agnostic `EventRelay` port
  `backend/src/common/events/event-relay.port.ts` và `InProcessRelay`
  `backend/src/common/events/in-process-relay.ts` dispatch tới handler registry.
- [ ] T028 [US3] Implement handler registry
  `backend/src/common/events/event-handler.registry.ts` (register `{type -> handler[]}`;
  mỗi handler có stable id để dedup).
- [ ] T029 [US3] Implement `@nestjs/schedule`-driven `OutboxDispatcher` trong
  `backend/src/common/events/outbox-dispatcher.service.ts` - scan `pending`, deliver qua
  relay, record `processed_events` (dedup), mark `dispatched`/`attempts++`/`failed`.
- [ ] T030 [US3] Wire `EventsModule` `backend/src/common/events/events.module.ts` và
  register trong `app.module.ts`.

### Pilot vertical slice (exams -> ranking)

- [ ] T031 [P] [US3] Define `ExamCompleted` event + payload trong
  `backend/src/modules/exams/events/exam-completed.event.ts` (theo
  `contracts/domain-events.md`); export type từ `exams/public-api.ts`.
- [ ] T032 [US3] Trong `backend/src/modules/exams/services/exam.service.ts`, wrap
  attempt-result persistence trong một transaction và emit `ExamCompleted` qua
  `OutboxWriter` trong cùng transaction đó; **remove** direct `RankingService`
  import/`awardPoints()` call và `RankingModule` import trong `exams.module.ts`.
- [ ] T033 [US3] Thêm handler `ranking.onExamCompleted`
  `backend/src/modules/ranking/events/on-exam-completed.handler.ts` - awards points +
  recomputes tier atomically (ADR-007), idempotent qua `processed_events`; register nó với
  handler registry.
- [ ] T034 [US3] Update `backend/.dependency-cruiser.js` để remove waiver
  `exams -> ranking` đã obsolete (chứng minh coupling đã gone).

### Tests

- [ ] T035 [P] [US3] Test: outbox row được ghi trong CÙNG transaction với attempt result
  (rollback -> không cái nào persist) trong `backend/test/events/outbox-atomicity.spec.ts`.
- [ ] T036 [P] [US3] Test: at-least-once + exactly-once effect - simulate crash giữa write
  và dispatch; khi restart event deliver once, points không double-applied -
  `backend/test/events/dispatch-crash.e2e-spec.ts`.
- [ ] T037 [P] [US3] Test: redelivery của cùng `eventId` được dedup bởi
  `processed_events` trong `backend/test/events/dedup.spec.ts`.

**Checkpoint**: Exam -> points/tier chạy fully event-driven; không còn `exams -> ranking`
import.

---

## Phase 6: User Story 4 - Idempotent commands + end-to-end correlation (Priority: P4)

**Goal**: state-changing commands retry an toàn; correlation id flow vào events + logs.

**Independent test**: POST một command hai lần với cùng `Idempotency-Key` -> effect apply
một lần, response identical; emitted event và logs share một `correlationId`. (SC-004,
SC-006)

**Depends on**: Foundational (CLS); reuse `processed_events` của US3 cho consumer dedup.

- [ ] T038 [P] [US4] Tạo `idempotency_keys` schema
  `backend/src/common/idempotency/schemas/idempotency-key.schema.ts` với unique
  `{key,route}` và TTL trên `createdAt` (data-model §4).
- [ ] T039 [US4] Implement `IdempotencyStore`
  `backend/src/common/idempotency/idempotency.store.ts` (insert `in-progress` -> complete
  với `responseSnapshot`; detect reuse qua `requestHash`).
- [ ] T040 [US4] Implement `IdempotencyInterceptor`
  `backend/src/common/idempotency/idempotency.interceptor.ts` - đọc `Idempotency-Key`,
  replay stored response khi `completed`, 409 khi in-progress / hash-mismatch; wire
  `IdempotencyModule` vào `app.module.ts`.
- [ ] T041 [US4] Apply idempotency cho designated critical state-changing commands (bắt
  đầu với exam submit / bất kỳ ranking-affecting command nào) qua configured
  required-routes list từ `idempotency.config.ts`.
- [ ] T042 [US4] Đảm bảo `correlationId` được stamp trên mọi emitted `DomainEvent` (qua
  `OutboxWriter`, từ CLS) và có mặt trong handler logs - verify wiring từ Foundational
  (T005-T008).
- [ ] T043 [P] [US4] Test: duplicate command với cùng key apply effect một lần + identical
  response; `requestHash` khác cho cùng key -> 409 -
  `backend/test/idempotency/idempotency.e2e-spec.ts`.
- [ ] T044 [P] [US4] Test: `correlationId` của một request identical qua request log,
  dispatcher, handler, và event payload -
  `backend/test/events/correlation-propagation.spec.ts`.

**Checkpoint**: retries safe; requests traceable end-to-end.

---

## Phase 7: User Story 5 - Gateway/BFF-ready edge, frozen contracts (Priority: P5)

**Goal**: external contracts unchanged; edge concerns centralized và gateway-frontable.

**Independent test**: contract-snapshot diff rỗng; đổi shape của một endpoint làm test fail
cho tới khi golden được update có chủ đích. (SC-003)

**Depends on**: Chỉ Setup (độc lập với US2-US4).

- [ ] T045 [P] [US5] Generate OpenAPI golden snapshot từ Swagger document hiện có vào
  `backend/test/contract/__snapshots__/openapi.golden.json` (xem
  `contracts/external-contract-snapshot.md`).
- [ ] T046 [P] [US5] Author Socket.IO event catalog golden
  `backend/test/contract/socket-events.catalog.md` (names + payload shapes) từ
  `notifications`/WS gateways.
- [ ] T047 [US5] Implement contract-snapshot test
  `backend/test/contract/openapi.contract.spec.ts` +
  `socket-events.contract.spec.ts` (diff current vs golden; fail on change) wired tới
  `npm run test:contract`.
- [ ] T048 [US5] Audit edge concerns (ValidationPipe, ResponseInterceptor,
  GlobalExceptionFilter, auth guards, SecurityThrottlerGuard, request-id) vẫn centralized
  tại edge (không per-module); document gateway-ready edge trong
  `backend/docs/edge-architecture.md`.

**Checkpoint**: contracts provably frozen; edge có hình dạng gateway.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [ ] T049 [P] Roll out `public-api.ts` consumption everywhere và burn down remaining
  `.dependency-cruiser.js` waivers về zero (hoặc residue documented, justified).
- [ ] T050 [P] Thêm outbox ops signals: Prometheus metrics + alert cho `failed`/aged-
  `pending` rows trong `backend/src/common/monitoring/`.
- [ ] T051 [P] Verify test coverage trên touched modules là >= pre-refactor baseline
  (SC-008); record before/after trong PR.
- [ ] T052 [P] Update docs: mark SAD §3.1 correlation-id done và note outbox/dispatcher +
  Exam -> ranking pilot delivered trong `q-broker-docs/{en,vi}/architecture/sad.md`;
  refresh `backend/README.md`.
- [ ] T053 [P] Verify Constitution §II được preserve (FR-017): `tsconfig` strictness
  unchanged, không có `any` mới ở boundaries, DTO/`class-validator` vẫn applied ở edge, và
  confirm `type-check` (`tsc --noEmit`/`nest build`) là một phần của CI gate.
- [ ] T054 Perform và document một **extraction dry-run** của một seam (Notification,
  Media, hoặc `ranking`) chứng minh scope chỉ là configuration + data movement với
  **không business-logic rewrite**; record effort estimate trong
  `backend/docs/extraction-dry-run.md` (SC-007).
- [ ] T055 Chạy full [quickstart.md](./quickstart.md) validation end-to-end; confirm cả
  năm story checkpoints và regression gate (`lint` + `type-check` + `test` +
  `boundaries` + `test:contract`) đều green.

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

- **US1** chỉ cần Setup -> nó là **MVP**.
- **US2** phụ thuộc US1 (gate enforce ownership).
- **US3** và **US4** phụ thuộc Foundational (CLS); consumer-dedup của US4 reuse
  `processed_events` của US3 (làm US3 trước, hoặc stub collection).
- **US5** độc lập (chỉ cần Setup) - có thể chạy parallel với US1/US2.

## Parallel Opportunities

- **Cross-story parallel**: US1 (boundaries) và US5 (contract freeze) có thể tiến hành
  đồng thời.
- **Within Setup**: T002, T003, T004 là `[P]`.
- **Within US1**: T013/T014 (`public-api.ts` files) và T011 là `[P]`.
- **Within US3**: schemas/envelope T023-T025 `[P]`; tests T035-T037 `[P]`.
- **Within US4**: T038 và tests T043/T044 `[P]`.
- **Polish**: T049-T053 `[P]` (T054 dry-run và T055 final validation chạy sequential/last).

## Implementation Strategy

- **MVP = US1 (P1)**: ship boundary gate + `public-api.ts` trước - nó chặn coupling mới
  ngay lập tức trong khi phần còn lại tiếp tục, và tự nó đã có giá trị.
- **Sau đó là pilot (US3)** trên Exam -> ranking để chứng minh event/outbox pattern
  end-to-end trước khi rollout events cho các flows khác.
- **Incremental**: US2 harden data ownership; US4 thêm idempotency/correlation; US5 freeze
  contracts; Polish burn down waivers và thêm ops signals. Mỗi phase là một increment có
  thể test độc lập (xem Independent test theo từng phase + `quickstart.md`).

