# Quickstart & Validation Guide: Backend Extraction-Readiness Refactor

**Feature**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md) · **Contracts**:
[contracts/](./contracts/) · **Data model**: [data-model.md](./data-model.md)

Guide này chứng minh từng user story trong năm user stories hoạt động end-to-end. Đây là
**validation/run guide**, không phải implementation. Mọi command chạy từ root của submodule
`backend/` trừ khi ghi khác. Scripts được đánh dấu _(added by implementation)_ chưa tồn tại
hiện tại - chúng được deliver bởi `/speckit-tasks` -> implementation.

## Prerequisites

- Node + npm; `npm ci` trong `backend/`.
- **MongoDB replica set** đang chạy (bắt buộc - outbox và point/tier updates dùng
  multi-document transactions). Single-node replica set đủ cho local validation.
- `.env` configured (Mongo URI trỏ tới replica set, `SWAGGER_ENABLED=true`).
- Start API: `npm run start:dev` (Swagger tại `http://localhost:8001/api-docs`).

> Success criteria được reference bên dưới (SC-00x) được define trong
> [spec.md](./spec.md#measurable-outcomes).

---

## Scenario 1 - Module boundaries are enforced (Story 1 · SC-001)

**Goal**: cross-module deep imports fail build; public-interface calls pass.

1. Chạy boundary check: `npm run boundaries` _(added by implementation - wrap
   `dependency-cruiser`)_ -> **expect: 0 violations** (pre-existing violations đã được
   remove hoặc nằm trong documented waiver list).
2. Plant một violation: trong bất kỳ module nào, thêm `import { XRepository } from
   '../<other-module>/repositories/x.repository'`.
3. Chạy lại `npm run boundaries` -> **expect: FAILS**, chỉ rõ offending import và rule
   (`no-cross-module-internals`).
4. Thay bằng import từ `public-api.ts` của module kia; chạy lại -> **passes**.
5. Revert experiment.

**Pass**: bước 1 & 4 report 0 violations; bước 3 fail với named import. Boundary rules và
waiver list nằm trong `backend/.dependency-cruiser.js` (xem
[contracts/module-public-api.md](./contracts/module-public-api.md)).

---

## Scenario 2 - Repository-encapsulated data, single-owner collections (Story 2 · SC-002)

**Goal**: không controller/foreign module nào chạm schema của module khác; mỗi collection
có một owner.

1. Review **collection-ownership map** ([data-model.md](./data-model.md)) -> **expect:
   every collection maps to exactly one owning module** (100%).
2. `npm run boundaries` (ruleset cũng cấm import `schemas/` của module khác) -> **expect:
   0 violations**.
3. Sanity grep: `grep -rE "from '.*/(schemas)/" src/modules --include=*.controller.ts`
   và foreign-module schema imports -> **expect: none** ngoài owning module.

**Pass**: ownership map complete và single-owner; không có foreign schema/model imports.

---

## Scenario 3 - Domain events + transactional outbox: Exam -> ranking pilot (Story 3 · SC-005)

**Goal**: completing an exam emit `ExamCompleted` atomically qua outbox; ranking handler
awards points/tier; delivery exactly-once xuyên crash.

1. Confirm decoupling: `grep -rn "ranking" src/modules/exams --include=*.ts` -> **expect:
   không direct import `RankingService`/`RankingModule`** (đã thay bằng event).
2. Complete một mock exam qua API (submit một attempt cho signed-in user).
3. Assert **atomic write**: collection `outbox` có đúng **một** row `ExamCompleted` cho
   attempt đó, được tạo trong cùng transaction với attempt result (kill process ngay sau
   submit, trước khi poller chạy, rồi inspect: hoặc cả result và outbox row tồn tại, hoặc
   không cái nào tồn tại).
4. Restart / để poller chạy -> ranking handler consume `ExamCompleted`, awards points và
   updates tier (point+tier trong một transaction, ADR-007). Verify `user_ranking_profile`
   của user và một row `point_transaction`.
5. **Crash/exactly-once**: force redelivery (ví dụ giữ outbox row `pending`, hoặc replay).
   -> **expect: points applied exactly once** (dedup qua `processed_events` unique
   `{handler,eventId}`).

**Pass**: một atomic `ExamCompleted`; points/tier update một lần kể cả khi redelivery;
`exams` không còn import `ranking`. Event & outbox shapes:
[contracts/domain-events.md](./contracts/domain-events.md),
[contracts/outbox-and-idempotency.md](./contracts/outbox-and-idempotency.md).

---

## Scenario 4 - Idempotent commands + correlation id (Story 4 · SC-004, SC-006)

**Goal**: retried commands apply once; một correlation id flow qua logs và events.

1. Chọn một state-changing endpoint bắt buộc idempotency (xem
   [contracts/outbox-and-idempotency.md](./contracts/outbox-and-idempotency.md)). Gửi nó
   **hai lần** với cùng header `Idempotency-Key: <uuid>`.
   -> **expect**: effect được apply **một lần**; cả hai responses identical (lần thứ hai
   served từ `idempotency_keys`).
2. Gửi cùng command với một **key mới** -> applies again (chứng minh key, không phải
   payload, là gate).
3. Trace correlation: tạo một request, note response header `X-Request-ID`, rồi grep logs
   cho id đó -> **expect** nó xuất hiện trong request log, downstream service logs, và
   field `correlationId` của emitted event (identical everywhere).

**Pass**: single effect cho repeated key; correlation id consistent xuyên log lines và
event payload.

---

## Scenario 5 - External contracts are frozen (Story 5 · SC-003)

**Goal**: refactor không đổi client-visible contract.

1. Chạy contract snapshot test: `npm run test:contract` _(added by implementation)_ ->
   compare OpenAPI JSON hiện tại (từ Swagger) + Socket.IO event catalog với committed
   golden -> **expect: empty diff / PASS** sau refactor.
2. Negative check: đổi response shape của bất kỳ endpoint nào -> `npm run test:contract`
   **FAILS** cho tới khi golden được intentionally regenerated (một hành động deliberate,
   reviewed).

**Pass**: snapshot match, không cần client change. Approach:
[contracts/external-contract-snapshot.md](./contracts/external-contract-snapshot.md).

---

## Regression gate (all stories · SC-008)

Chạy full merge gate - **tất cả phải green**:

```bash
npm run lint
npm run test          # unit + integration
npm run boundaries    # (added) module-boundary gate
npm run test:contract # (added) frozen external contracts
npm run test:cov      # coverage must not regress vs. baseline
```

**Pass**: lint + type-check + tests + boundaries + contract snapshot đều green; coverage
trên touched modules >= baseline (SC-008); không cần `mini-app`/`mobile-app` change.

