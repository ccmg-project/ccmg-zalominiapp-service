# Data Model: Backend Extraction-Readiness Refactor

**Phase 1** · [plan.md](./plan.md) · [spec.md](./spec.md) · [research.md](./research.md)

Scope: các **persistence entities mới** mà refactor đưa vào, cộng với conceptual models
(module boundary, collection ownership, correlation context). Field sketches theo kiểu
Mongoose; indexes được ghi rõ. Không existing domain schema nào bị modify - việc này là
additive và behavior-preserving.

---

## 1. DomainEvent (envelope) - conceptual, không phải collection

Shape chung mà mọi domain event chia sẻ. Broker-agnostic: cùng envelope này hôm nay được
lưu trong outbox và về sau có thể relay tới external broker mà không đổi producer.

| Field | Type | Purpose |
|-------|------|---------|
| `eventId` | UUID (string) | Globally unique id; dedup key cho consumers |
| `type` | string enum | Event name, ví dụ `ExamCompleted`, `PointsAwarded`, `TierChanged` |
| `occurredAt` | Date | Khi state change xảy ra (producer clock) |
| `aggregateType` | string | Owning aggregate, ví dụ `ExamAttempt` |
| `aggregateId` | string | Id của aggregate instance |
| `correlationId` | string | Request/trace id mang từ CLS (xem §7) |
| `version` | int | Envelope/schema version để evolution (bắt đầu từ `1`) |
| `payload` | object (typed theo `type`) | Event-specific data (xem `contracts/domain-events.md`) |

Invariant: một event **immutable** sau khi được ghi.

---

## 2. Collection `outbox`

Pending domain events, được ghi **atomically** cùng state change tạo ra chúng (bên trong
`session.withTransaction` - pattern đã dùng trong `ranking`). Một polling dispatcher
(`@nestjs/schedule`) scan và deliver chúng.

| Field | Type | Purpose |
|-------|------|---------|
| `_id` / `eventId` | UUID | Primary id = `eventId` của event |
| `type` | string | Event name |
| `aggregateType` | string | Aggregate kind |
| `aggregateId` | string | Aggregate instance |
| `payload` | object | Event payload |
| `correlationId` | string | Mang từ CLS tại emit time |
| `occurredAt` | Date | Producer timestamp |
| `status` | enum `pending` \| `dispatched` \| `failed` | Delivery state |
| `attempts` | int | Số lần delivery attempt (cho backoff/alerting) |
| `dispatchedAt` | Date \| null | Khi dispatch thành công |
| `error` | string \| null | Last failure reason (khi `failed`) |

**Indexes**

- `{ status: 1, occurredAt: 1 }` - poller scan `pending` cũ nhất trước.
- unique `{ eventId: 1 }` - một row cho mỗi event.
- (optional) TTL trên `dispatchedAt` để prune delivered rows sau retention window.

**Lifecycle:** `pending` -> (dispatcher deliver tới mọi handlers, mỗi handler được record
trong `processed_events`) -> `dispatched`; khi handler error -> `attempts++`, giữ
`pending`, hoặc `failed` sau max-attempts threshold (surfaced cho ops).

---

## 3. Collection `processed_events`

Consumer-side dedup ledger, cho phép **at-least-once** delivery với **idempotent** handling:
handler record `(handler, eventId)` sau success; redelivery được skip khi pair đã tồn tại.

| Field | Type | Purpose |
|-------|------|---------|
| `handler` | string | Logical consumer id, ví dụ `ranking.onExamCompleted` |
| `eventId` | UUID | Event đã được process |
| `processedAt` | Date | Khi handler này xử lý xong event |

**Index:** unique `{ handler: 1, eventId: 1 }` - dedup guarantee. Duplicate insert (bị bắt
như duplicate-key error) nghĩa là "already processed" -> handler no-op.

---

## 4. Collection `idempotency_keys`

Hỗ trợ safe retries của state-changing commands. Call đầu tiên tạo row `in-progress`; khi
complete thì response được store; retry với cùng key trả stored response thay vì apply
effect lần nữa.

| Field | Type | Purpose |
|-------|------|---------|
| `key` | string | Giá trị header `Idempotency-Key` do client cung cấp |
| `route` | string | Operation/route scope, ví dụ `POST /exams/:id/submit` |
| `userId` | string \| null | Owner scope (optional, tránh reuse key xuyên users) |
| `requestHash` | string | Hash của request body -> detect key reuse với payload khác (409) |
| `status` | enum `in-progress` \| `completed` | Processing state |
| `responseSnapshot` | `{ statusCode, body }` \| null | Stored result để replay khi retry |
| `createdAt` | Date | Creation time (drive TTL) |

**Indexes**

- unique `{ key: 1, route: 1 }` (optionally include `userId`) - một effect cho mỗi key/route.
- TTL trên `createdAt` (ví dụ 24h) - keys expire; window match retry realism.

**Flow:** insert `in-progress` (unique index serialize concurrent retries) -> process ->
update thành `completed` với `responseSnapshot`. Retry khi `in-progress` -> 409/urge retry;
retry khi `completed` -> replay `responseSnapshot`; cùng key + `requestHash` khác -> 409.

---

## 5. Collection-ownership map (Story 2 / FR-006 deliverable)

Mỗi collection có **đúng một owning module**. Derived từ current schemas; các item đánh dấu
**TBD** cần confirm trong audit Story 2 (một số collections hiện được đọc bởi nhiều modules
và phải assign một single owner, các module còn lại migrate sang public interface của owner
hoặc events).

| Collection (schema) | Owning module | Notes |
|---------------------|---------------|-------|
| `users` (user.schema) | **users** | `User` model registered trong users; `auth`/`admin-auth`/`user-roles` phải read qua public API của users - TBD confirm |
| `roles` (role.schema) | **roles** | - |
| `permissions`, `role-permissions` | **permissions** | role-permission mapping owned here |
| `user-roles` (user-role.schema) | **user-roles** | join giữa users & roles |
| `announcements` | **announcements** | - |
| `banners` | **banners** | - |
| `bookmarks` | **bookmarks** | - |
| `courses` | **courses** | - |
| `custom-exams` | **custom-exams** | - |
| `dictionaries` | **dictionaries** | - |
| `essays` | **essays** | - |
| `exams`, `exam-history` | **exams** | attempt/history owned by exams |
| `lessons` | **lessons** | - |
| `questions` | **questions** | consumed by exams qua public API - TBD confirm no deep import |
| `topics` | **topics** | - |
| `tts-abbreviations` | **tts-abbreviations** | - |
| `video-ads` | **video-ads** | - |
| `wrong-questions` | **wrong-questions** | fed từ exam answers (future: qua `AnswerAnsweredWrong` event) |
| `point-transaction` | **ranking** | points ledger |
| `ranking-config` | **ranking** | operator-configurable thresholds |
| `user-learning-streak` | **ranking** | streaks |
| `user-ranking-profile` | **ranking** | tier/points profile |
| approval: `change-request`, `change-target-map`, `import-batch`, `approval-shared` | **approval** | generic approval engine's own store |
| `notifications` (log/subscriptions) | **notifications** | schema TBD - confirm during audit |
| registration data | **registration** | schema TBD - confirm during audit |
| admin-auth data | **admin-auth** | schema TBD - confirm during audit |
| `outbox`, `processed_events`, `idempotency_keys` | **common (platform)** | infra collections owned by shared platform layer, không phải domain module |

> Finalized map được commit làm authoritative reference; boundary gate (Story 1) ngăn mọi
> module chạm vào collection mà nó không own.

---

## 6. Module boundary model (conceptual)

Một module được model như sau:

```text
Module {
  publicApi:      exported service interface(s) + shared DTOs + emitted-event types  (public-api.ts)
  internal:       controllers, services impl, repositories, schemas   (NOT importable by others)
  ownedCollections: [ ... ]        // từ ownership map (§5)
  emits:          [ DomainEvent types ]
  consumes:       [ DomainEvent types qua handlers ]
}
```

**Pilot (Story 3):** direct call hiện tại được thay bằng event.

| | Before (coupled) | After (decoupled) |
|---|---|---|
| `exams` | import `RankingService`, gọi `awardPoints()` synchronously | emit `ExamCompleted` vào outbox trong attempt-save transaction |
| `ranking` | được `exams` gọi trực tiếp | consume `ExamCompleted` qua `ranking.onExamCompleted`; awards points + recomputes tier atomically (ADR-007); dedup qua `processed_events` |

Result: deep import `exams -> ranking` được remove; hai bên chỉ phụ thuộc vào event contract.

---

## 7. Correlation context (không phải collection)

`correlationId` bắt nguồn ở edge (`RequestIdMiddleware`, `x-request-id`), được đặt vào
**CLS** (`nestjs-cls` / AsyncLocalStorage), và được services đọc - không truyền tay như
parameter. Nó được stamp lên mọi `outbox` event và mọi Winston log line, để một request
có thể trace xuyên request handler, async dispatcher, và event handlers.

---

## Validation rules / invariants

- **Atomic emit:** một `outbox` row được ghi trong **cùng transaction** với state change
  mà nó mô tả - cả hai commit hoặc không cái nào commit (FR-009).
- **Single owner:** mỗi collection map tới đúng một owning module (FR-006); không module
  nào read/write collection mà nó không own (FR-005/FR-007).
- **Dedup guarantee:** `{ handler, eventId }` unique trong `processed_events`; một handler
  apply một event tối đa một lần (FR-010/FR-014).
- **Idempotent commands:** `{ key, route }` unique trong `idempotency_keys`; một effect cho
  mỗi key; `requestHash` mismatch cho cùng key bị reject (FR-012).
- **Immutable events:** event/outbox payload không bao giờ mutate sau write (chỉ
  `status`/`attempts`/`dispatchedAt`/`error` transition).
- **Broker-agnostic:** envelope và dispatcher không mang transport-specific fields, để
  future broker relay là drop-in (FR-011).

