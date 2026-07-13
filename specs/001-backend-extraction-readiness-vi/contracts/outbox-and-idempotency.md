# Contract: Outbox, Idempotency & Correlation

**Phục vụ**: Story 3 (FR-009...FR-011), Story 4 (FR-012, FR-013)

## 1. Transactional outbox (write contract)

Producer MUST persist domain event **atomically with the state change**:

```ts
session.withTransaction(async () => {
  await repo.save(stateChange, { session });        // domain write
  await outbox.append(event, { session });          // outbox write - same txn
});
```

Cả hai cùng commit hoặc không cái nào commit - không event nào bị mất giữa DB write và
publish (FR-009). Dùng pattern `session.withTransaction` đã có trong module `ranking`.

### `outbox` record

| Field | Type | Ghi chú |
|-------|------|---------|
| `eventId` | UUID | Khớp với event envelope |
| `type`, `version` | string / int | Event identity |
| `aggregateType`, `aggregateId` | string | Source aggregate |
| `payload`, `correlationId` | object / string | Event body + trace id |
| `status` | enum | `pending` -> `dispatched` \| `failed` |
| `attempts` | int | Tăng theo từng dispatch try |
| `occurredAt`, `dispatchedAt` | datetime | Timing |

### Dispatch

- Một **poller** (`@nestjs/schedule`) đọc `pending` events theo thứ tự oldest-first và đưa
  chúng cho broker-agnostic **`EventRelay` port**. Implementation hôm nay là một
  **in-process relay** invoke handler registry; broker relay trong tương lai thay thế nó
  mà **không đổi producer** (FR-011).
- Delivery là **at-least-once**; khi success -> `dispatched`, khi error -> retry/`failed`
  với backoff. Consumers dedup bằng `eventId` qua `processed_events` (unique
  `{handler, eventId}`).

## 2. Idempotency (command contract)

| Aspect | Rule |
|--------|------|
| Header | `Idempotency-Key: <client-supplied token>` trên state-changing commands (POST/PUT/PATCH/DELETE) |
| Requirement | **Required** cho designated critical commands; accepted (optional) ở nơi khác |
| Store | Collection `idempotency_keys`, **unique** trên `{key, route, userId}`, có **TTL** expiry |
| Behavior | Call đầu tiên process và store `{status, response}`; replay với cùng key trả **stored response** mà không apply effect lần nữa (FR-012) |
| In-flight | Concurrent duplicate chờ/trả conflict thay vì double-processing |

## 3. Correlation-id propagation

- `RequestIdMiddleware` hiện có generate/accept `x-request-id` tại edge.
- `nestjs-cls` (AsyncLocalStorage) được seed với id đó ở request start, giúp id available
  cho mọi inner service calls **mà không cần truyền parameters thủ công** (FR-013).
- Id được stamp vào: mọi **Winston log line**, mọi **outbox event `correlationId`**, và
  (về sau) outbound cross-service calls - để một request traceable end-to-end qua events
  và logs.

## Validation hooks

- Outbox atomicity: simulate crash giữa domain write và dispatch -> khi restart event vẫn
  dispatch với exactly-once effective result (SC-005).
- Idempotency: replay critical command với cùng key -> single effect (SC-004).
- Correlation: một request -> cùng id trong logs và emitted event (SC-006).

