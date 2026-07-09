# Contract: Outbox, Idempotency & Correlation

**Serves**: Story 3 (FR-009…FR-011), Story 4 (FR-012, FR-013)

## 1. Transactional outbox (write contract)

A producer MUST persist the domain event **atomically with the state change**:

```
session.withTransaction(async () => {
  await repo.save(stateChange, { session });        // domain write
  await outbox.append(event, { session });          // outbox write — same txn
});
```

Both commit or neither does — no event is lost between the DB write and publish (FR-009).
Uses the `session.withTransaction` pattern already present in the `ranking` module.

### `outbox` record

| Field | Type | Notes |
|-------|------|-------|
| `eventId` | UUID | Matches the event envelope |
| `type`, `version` | string / int | Event identity |
| `aggregateType`, `aggregateId` | string | Source aggregate |
| `payload`, `correlationId` | object / string | Event body + trace id |
| `status` | enum | `pending` → `dispatched` \| `failed` |
| `attempts` | int | Incremented per dispatch try |
| `occurredAt`, `dispatchedAt` | datetime | Timing |

### Dispatch

- A **poller** (`@nestjs/schedule`) reads `pending` events oldest-first and hands them to a
  broker-agnostic **`EventRelay` port**. Today's implementation is an **in-process relay**
  invoking the handler registry; a future broker relay replaces it with **no producer
  change** (FR-011).
- Delivery is **at-least-once**; on success → `dispatched`, on error → ret/`failed` with
  backoff. Consumers dedup by `eventId` via `processed_events` (unique `{handler, eventId}`).

## 2. Idempotency (command contract)

| Aspect | Rule |
|--------|------|
| Header | `Idempotency-Key: <client-supplied token>` on state-changing commands (POST/PUT/PATCH/DELETE) |
| Requirement | **Required** for designated critical commands; accepted (optional) elsewhere |
| Store | `idempotency_keys` collection, **unique** on `{key, route, userId}`, **TTL** expiry |
| Behavior | First call processes and stores `{status, response}`; a replay with the same key returns the **stored response** without re-applying the effect (FR-012) |
| In-flight | A concurrent duplicate waits/returns a conflict rather than double-processing |

## 3. Correlation-id propagation

- The existing `RequestIdMiddleware` generates/accepts `x-request-id` at the edge.
- `nestjs-cls` (AsyncLocalStorage) is seeded with that id at request start, making it
  available to all inner service calls **without threading parameters** (FR-013).
- The id is stamped onto: every **Winston log line**, every **outbox event's
  `correlationId`**, and (later) outbound cross-service calls — so one request is traceable
  end-to-end through events and logs.

## Validation hooks

- Outbox atomicity: simulate a crash between domain write and dispatch → on restart the
  event still dispatches exactly-once effectively (SC-005).
- Idempotency: replay a critical command with the same key → single effect (SC-004).
- Correlation: one request → same id in its logs and emitted event (SC-006).
