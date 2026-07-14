# Data Model: Backend Extraction-Readiness Refactor

**Phase 1** · [plan.md](./plan.md) · [spec.md](./spec.md) · [research.md](./research.md)

Scope: the **new** persistence entities the refactor introduces, plus the conceptual
models (module boundary, collection ownership, correlation context). Field sketches are
Mongoose-style; indexes are explicit. No existing domain schema is modified — this work is
additive and behavior-preserving.

---

## 1. DomainEvent (envelope) — conceptual, not a collection

The common shape every domain event shares. Broker-agnostic: the same envelope is stored
in the outbox today and can be relayed to an external broker later with no producer change.

| Field | Type | Purpose |
|-------|------|---------|
| `eventId` | UUID (string) | Globally unique id; the dedup key for consumers |
| `type` | string enum | Event name, e.g. `ExamCompleted`, `PointsAwarded`, `TierChanged` |
| `occurredAt` | Date | When the state change happened (producer clock) |
| `aggregateType` | string | Owning aggregate, e.g. `ExamAttempt` |
| `aggregateId` | string | Id of the aggregate instance |
| `correlationId` | string | Request/trace id carried from CLS (see §7) |
| `version` | int | Envelope/schema version for evolution (start at `1`) |
| `payload` | object (typed per `type`) | Event-specific data (see `contracts/domain-events.md`) |

Invariant: an event is **immutable** once written.

---

## 2. `outbox` collection

Pending domain events, written **atomically** with the state change that produced them
(inside `session.withTransaction` — the pattern already used by `ranking`). A polling
dispatcher (`@nestjs/schedule`) scans and delivers them.

| Field | Type | Purpose |
|-------|------|---------|
| `_id` / `eventId` | UUID | Primary id = the event's `eventId` |
| `type` | string | Event name |
| `aggregateType` | string | Aggregate kind |
| `aggregateId` | string | Aggregate instance |
| `payload` | object | Event payload |
| `correlationId` | string | Carried from CLS at emit time |
| `occurredAt` | Date | Producer timestamp |
| `status` | enum `pending` \| `dispatched` \| `failed` | Delivery state |
| `attempts` | int | Delivery attempts (for backoff/alerting) |
| `dispatchedAt` | Date \| null | When successfully dispatched |
| `error` | string \| null | Last failure reason (when `failed`) |

**Indexes**
- `{ status: 1, occurredAt: 1 }` — poller scans oldest `pending` first.
- unique `{ eventId: 1 }` — one row per event.
- (optional) TTL on `dispatchedAt` to prune delivered rows after a retention window.

**Lifecycle:** `pending` → (dispatcher delivers to all handlers, each recorded in
`processed_events`) → `dispatched`; on handler error → `attempts++`, remain `pending`, or
`failed` after a max-attempts threshold (surfaced for ops).

---

## 3. `processed_events` collection

Consumer-side dedup ledger enabling **at-least-once** delivery with **idempotent**
handling: a handler records `(handler, eventId)` after success; redelivery is skipped when
the pair already exists.

| Field | Type | Purpose |
|-------|------|---------|
| `handler` | string | Logical consumer id, e.g. `ranking.onExamCompleted` |
| `eventId` | UUID | The event that was processed |
| `processedAt` | Date | When this handler finished the event |

**Index:** unique `{ handler: 1, eventId: 1 }` — the dedup guarantee. A duplicate insert
(caught as a duplicate-key error) means "already processed" → the handler no-ops.

---

## 4. `idempotency_keys` collection

Backs safe retries of state-changing commands. On first call the row is created
`in-progress`; on completion the response is stored; a retry with the same key returns the
stored response instead of re-applying the effect.

| Field | Type | Purpose |
|-------|------|---------|
| `key` | string | Client-supplied `Idempotency-Key` header value |
| `route` | string | Operation/route scope (e.g. `POST /exams/:id/submit`) |
| `userId` | string \| null | Owner scope (optional, defends against key reuse across users) |
| `requestHash` | string | Hash of the request body → detect key reuse with a different payload (409) |
| `status` | enum `in-progress` \| `completed` | Processing state |
| `responseSnapshot` | `{ statusCode, body }` \| null | Stored result to replay on retry |
| `createdAt` | Date | Creation time (drives TTL) |

**Indexes**
- unique `{ key: 1, route: 1 }` (optionally include `userId`) — one effect per key/route.
- TTL on `createdAt` (e.g. 24h) — keys expire; the window matches retry realism.

**Flow:** insert `in-progress` (unique index serializes concurrent retries) → process →
update to `completed` with `responseSnapshot`. Retry while `in-progress` → 409/urge retry;
retry when `completed` → replay `responseSnapshot`; same key + different `requestHash` → 409.

---

## 5. Collection-ownership map (Story 2 / FR-006 deliverable)

Each collection has **exactly one owning module**. Derived from the current schemas; items
marked **TBD** need confirmation during the Story-2 audit (some collections are read by
several modules today and must be assigned a single owner, with others migrating to the
owner's public interface or events).

| Collection (schema) | Owning module | Notes |
|---------------------|---------------|-------|
| `users` (user.schema) | **users** | `User` model registered in users; `auth`/`admin-auth`/`user-roles` must read via users' public API — TBD confirm |
| `roles` (role.schema) | **roles** | — |
| `permissions`, `role-permissions` | **permissions** | role↔permission mapping owned here |
| `user-roles` (user-role.schema) | **user-roles** | join between users & roles |
| `announcements` | **announcements** | — |
| `banners` | **banners** | — |
| `bookmarks` | **bookmarks** | — |
| `courses` | **courses** | — |
| `custom-exams` | **custom-exams** | — |
| `dictionaries` | **dictionaries** | — |
| `essays` | **essays** | — |
| `exams`, `exam-history` | **exams** | attempt/history owned by exams |
| `lessons` | **lessons** | — |
| `questions` | **questions** | consumed by exams via public API — TBD confirm no deep import |
| `topics` | **topics** | — |
| `tts-abbreviations` | **tts-abbreviations** | — |
| `video-ads` | **video-ads** | — |
| `wrong-questions` | **wrong-questions** | fed from exam answers (future: via `AnswerAnsweredWrong` event) |
| `point-transaction` | **ranking** | points ledger |
| `ranking-config` | **ranking** | operator-configurable thresholds |
| `user-learning-streak` | **ranking** | streaks |
| `user-ranking-profile` | **ranking** | tier/points profile |
| approval: `change-request`, `change-target-map`, `import-batch`, `approval-shared` | **approval** | generic approval engine's own store |
| `notifications` (log/subscriptions) | **notifications** | schema TBD — confirm during audit |
| registration data | **registration** | schema TBD — confirm during audit |
| admin-auth data | **admin-auth** | schema TBD — confirm during audit |
| `outbox`, `processed_events`, `idempotency_keys` | **common (platform)** | infra collections owned by the shared platform layer, not a domain module |

> The finalized map is committed as the authoritative reference; the boundary gate (Story 1)
> prevents any module from touching a collection it does not own.

---

## 6. Module boundary model (conceptual)

A module is modeled as:

```
Module {
  publicApi:      exported service interface(s) + shared DTOs + emitted-event types  (public-api.ts)
  internal:       controllers, services impl, repositories, schemas   (NOT importable by others)
  ownedCollections: [ ... ]        // from the ownership map (§5)
  emits:          [ DomainEvent types ]
  consumes:       [ DomainEvent types via handlers ]
}
```

**Pilot (Story 3):** the current **direct** call is replaced by an event.

| | Before (coupled) | After (decoupled) |
|---|---|---|
| `exams` | imports `RankingService`, calls `awardPoints()` synchronously | emits `ExamCompleted` to the outbox in the attempt-save transaction |
| `ranking` | called directly by `exams` | consumes `ExamCompleted` via `ranking.onExamCompleted`; awards points + recomputes tier atomically (ADR-007); dedup via `processed_events` |

Result: the `exams → ranking` deep import is removed; both sides depend only on the event
contract.

---

## 7. Correlation context (not a collection)

`correlationId` originates at the edge (`RequestIdMiddleware`, `x-request-id`), is placed
in **CLS** (`nestjs-cls` / AsyncLocalStorage), and is read—not threaded—by services. It is
stamped onto every `outbox` event and every Winston log line, so a single request is
traceable across the request handler, the async dispatcher, and event handlers.

---

## Validation rules / invariants

- **Atomic emit:** an `outbox` row is written in the **same transaction** as the state
  change it describes — both commit or neither (FR-009).
- **Single owner:** every collection maps to exactly one owning module (FR-006); no module
  reads/writes a collection it does not own (FR-005/FR-007).
- **Dedup guarantee:** `{ handler, eventId }` is unique in `processed_events`; a handler
  applies an event at most once (FR-010/FR-014).
- **Idempotent commands:** `{ key, route }` is unique in `idempotency_keys`; one effect per
  key; mismatched `requestHash` for the same key is rejected (FR-012).
- **Immutable events:** an event/outbox payload is never mutated after write (only
  `status`/`attempts`/`dispatchedAt`/`error` transition).
- **Broker-agnostic:** the envelope and dispatcher carry no transport-specific fields, so a
  future broker relay is a drop-in (FR-011).
