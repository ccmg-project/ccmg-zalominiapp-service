# Phase 0 - Research & Decisions: Backend Extraction-Readiness Refactor

**Feature**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md) · **Date**: 2026-07-05

Mọi decision bên dưới đã settled; **không còn NEEDS CLARIFICATION**. Facts được verify
against submodule `backend` (`main` @ v1.1.1).

---

## 1. Module-boundary enforcement tool

- **Decision:** Dùng **`dependency-cruiser`** (dev dependency) làm CI boundary gate. Rules
  cấm mọi import chạm vào internals của module khác (`repositories/`, `schemas/`,
  `services/`, hoặc bất kỳ file nào ngoài public surface của module); target
  cross-module import duy nhất được phép là **`public-api.ts`** barrel của module. Thêm
  ESLint rule `no-restricted-imports` cho cùng paths để có editor-time feedback.
  Pre-existing violations chưa fix ngay được đưa vào explicit, commented
  **waiver allow-list** trong `.dependency-cruiser.js`.
- **Rationale:** Path-based rules map sạch vào layout `src/modules/<module>`;
  `dependency-cruiser` chạy như standalone CI step (fit gate `npm` + ESLint + Jest hiện
  có), produce violation report chỉ rõ offending import, và có thể render dependency graph
  cho audits - tất cả không cần đổi build system.
- **Alternatives considered:** `eslint-plugin-boundaries` (element-type model dùng được,
  nhưng module-to-module ruleset và graph output rõ hơn trong dependency-cruiser); **Nx**
  (áp một build/workspace system mới - quá invasive cho một submodule); convention-only
  (erodes silently; reviewers miss deep imports).

## 2. Module public surface

- **Decision:** Mỗi module expose một **`public-api.ts`** duy nhất, chỉ export service
  interface(s) và DTOs/event types mà module khác được phép dùng. Mọi thứ khác
  (repositories, schemas, internal services, controllers) không export và unreachable từ
  ngoài module.
- **Rationale:** Curated surface là in-process analogue của public contract của service;
  nó làm rõ "module khác được phụ thuộc vào cái gì" và chính là thứ dependency-cruiser rule
  key on. Nó cũng trở thành seam tự nhiên khi module về sau được extracted (`public-api`
  map tới API/client của service).
- **Alternatives considered:** Barrel `index.ts` re-export everything (phá mục đích -
  internals leak); TS project references (build wiring nặng hơn, không express intent rõ
  bằng, và không gate tại review time).

## 3. Domain events + transactional outbox trên MongoDB

- **Decision:** Producers ghi domain state change **và** một document `outbox` trong cùng
  `session.withTransaction(...)` - reuse transaction pattern module `ranking` đã dùng. Một
  **polling dispatcher** build trên `@nestjs/schedule` hiện có đọc `pending` outbox rows,
  deliver từng event tới in-process handler registry sau một broker-agnostic **`EventRelay`
  port**, và mark chúng `dispatched`. Delivery là **at-least-once**.
- **Rationale:** Outbox bảo đảm event và state change commit atomic (không mất event khi
  crash giữa DB write và publish) - core requirement (FR-009). Không cần infrastructure
  mới: transactions và scheduler đã tồn tại. `EventRelay` port nghĩa là cùng producers vẫn
  hoạt động không đổi khi real broker được giới thiệu tại extraction time (FR-011, SAD
  ADR-003) - chỉ swap relay implementation.
- **Alternatives considered:** MongoDB **change streams** để tail outbox (latency thấp hơn
  nhưng operational complexity và cursor/resume handling cao hơn - deferred, về sau có thể
  replace polling sau cùng port); chỉ dùng **`@nestjs/event-emitter`** (in-memory, không
  durable/atomic - event biến mất khi crash); **dual-write** (emit after commit không có
  outbox - mất event nếu process chết giữa hai write).

## 4. In-process delivery + deduplication

- **Decision:** Dispatcher route mỗi event tới handlers qua **registry keyed by event
  type**. Handlers phải idempotent; duplicate delivery được hấp thụ bởi collection
  **`processed_events` với unique index `{handler, eventId}`** - handler đã process event id
  thì no-op.
- **Rationale:** At-least-once delivery khiến duplicates là bình thường, nên dedup phải ở
  consumer. Unique-index insert là guard rẻ, đúng, và mirror cách consumers của future
  broker sẽ hoạt động.
- **Alternatives considered:** Chỉ dựa vào consumer-native idempotency (fragile - mỗi
  handler phải tự re-derive; dễ sai); exactly-once delivery (không achievable với poller
  đơn giản - cố ý không attempt).

## 5. Idempotency keys

- **Decision:** State-changing commands accept header **`Idempotency-Key`**. Một interceptor
  check collection **`idempotency_keys`** (unique index trên `key + route [+ user]`,
  TTL-expired); hit thì return stored response, miss thì process và store outcome.
  Idempotency **required cho designated critical commands** (ví dụ mọi thứ awards points
  hoặc về sau initiate payment) và available cho phần còn lại.
- **Rationale:** Standard, transport-level idempotency mechanism làm retry safe - điều kiện
  tiên quyết cho at-least-once event flows và future cross-service calls (FR-012). Unique
  index + TTL đơn giản và tự clean.
- **Alternatives considered:** Chỉ natural/business keys (dùng được cho vài commands,
  không phải general mechanism); không idempotency (rejected - retries double-apply effects
  như double points).

## 6. Correlation-id propagation

- **Decision:** Thêm **`nestjs-cls`** (AsyncLocalStorage). Seed CLS context từ id của
  **`RequestIdMiddleware` hiện có** (`x-request-id`). Include correlation id trong Winston
  log format và trong mọi field `correlationId` của outbox event để nó flow request ->
  service calls -> events -> logs.
- **Rationale:** Id đã được generate ở edge; CLS carry nó implicitly qua async calls mà
  không truyền parameter xuyên 24 modules. Nó làm cross-boundary flows traceable ngay bây
  giờ và sau extraction (FR-013).
- **Alternatives considered:** Manual parameter threading (invasive, error-prone ở scale);
  hand-rolled AsyncLocalStorage wrapper (reinvent `nestjs-cls`, vốn đã integrate với Nest
  lifecycles và interceptors/guards).

## 7. Contract freeze / snapshot

- **Decision:** Giữ **golden snapshot** của generated **OpenAPI JSON** (Swagger đã
  configured) cộng với maintained **Socket.IO event catalog**. Một Jest test regenerate
  contract hiện tại và **fail on any diff** against golden files.
- **Rationale:** Guarantee trung tâm của refactor là external contracts không đổi
  (FR-015, SC-003). Golden-file diff là regression guard rẻ, tự động, chạy trong test gate
  hiện có; OpenAPI doc đã tồn tại nên snapshot gần như miễn phí.
- **Alternatives considered:** Pact / consumer-driven contract testing (giá trị dài hạn,
  nhưng nặng để dựng cho mục tiêu freeze-in-place); manual review only (không enforceable).

## 8. MongoDB transaction prerequisite

- **Decision:** Dựa vào **replica set hiện có** - multi-document transactions đã được dùng
  bởi module `ranking`, nên atomic write của outbox được support hôm nay. Document
  replica-set requirement cho local/dev/CI environments.
- **Rationale:** Không cần infrastructure mới; atomicity guarantee (FR-009) đã reachable
  trong mọi environment chạy current `ranking` code.
- **Alternatives considered:** Non-transactional dual write (breaks atomicity - đúng failure
  mode mà outbox tồn tại để ngăn).

## 9. Pilot slice & rollout order

- **Decision:** First vertical slice = **Exam -> ranking**. Thay direct call hiện tại
  `ExamService -> RankingService.awardPoints(...)` bằng **`ExamCompleted`** domain event
  được ghi vào outbox; handler phía ranking consume event và awards points / updates tier
  atomically (theo SAD ADR-007). Việc này đồng thời (a) exercise outbox + idempotency +
  correlation end-to-end và (b) **remove deep import `exams -> ranking`**, chứng minh
  boundary rule trên case thật. Sau đó: establish shared machinery + `public-api.ts`
  barrels, turn on boundary gate repo-wide (với waivers), complete collection-ownership
  map, và adopt events cho các high-value flows tiếp theo.
- **Rationale:** Pilot là một coupling thật đang tồn tại và một atomic-write case thật, nên
  nó validate mọi mechanism cùng lúc với real code, blast radius thấp.
- **Alternatives considered:** Big-bang conversion mọi modules cùng lúc (rủi ro cao, khó
  review, stall delivery); machinery-only không có real consumer (không chứng minh design).

---

## Open risks / follow-ups

- **Replica set everywhere:** transactions (và do đó atomic outbox write) cần MongoDB
  replica set trong **mọi** environment - local, CI, preview, prod. Phải verify trong CI setup.
- **Poll interval vs. latency:** scheduled dispatcher trade latency lấy simplicity; tune
  interval, và giữ `EventRelay` port để change streams (hoặc broker) có thể replace polling
  về sau mà không chạm producers.
- **Idempotency adoption is opt-in for existing clients:** contracts frozen, nên header
  `Idempotency-Key` optional cho current callers; enforce chỉ trên designated critical
  commands và document expectation cho clients mới.
- **Ownership disputes:** collections hiện được chạm bởi hơn một module cần single owner;
  bên còn lại migrate sang `public-api` của owner hoặc sang events - track như waivered
  tech debt cho tới khi resolved.
- **Waiver decay:** boundary waiver allow-list phải được burn down theo thời gian, không
  được xem là permanent; review mỗi release.

