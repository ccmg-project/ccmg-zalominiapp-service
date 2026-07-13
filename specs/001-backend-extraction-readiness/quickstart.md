# Quickstart & Validation Guide: Backend Extraction-Readiness Refactor

**Feature**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md) · **Contracts**: [contracts/](./contracts/) · **Data model**: [data-model.md](./data-model.md)

This guide proves each of the five user stories works end-to-end. It is a **validation/run
guide**, not implementation. All commands run from the `backend/` submodule root unless
noted. Scripts marked _(added by implementation)_ do not exist yet — they are delivered by
`/speckit-tasks` → implementation.

## Prerequisites

- Node + npm; `npm ci` in `backend/`.
- **MongoDB replica set** running (required — the outbox and point/tier updates use
  multi-document transactions). A single-node replica set is fine for local validation.
- `.env` configured (Mongo URI pointing at the replica set, `SWAGGER_ENABLED=true`).
- Start the API: `npm run start:dev` (Swagger at `http://localhost:8001/api-docs`).

> Success criteria referenced below (SC-00x) are defined in [spec.md](./spec.md#measurable-outcomes).

---

## Scenario 1 — Module boundaries are enforced (Story 1 · SC-001)

**Goal**: cross-module deep imports fail the build; public-interface calls pass.

1. Run the boundary check: `npm run boundaries` _(added by implementation — wraps
   `dependency-cruiser`)_ → **expect: 0 violations** (pre-existing ones are removed or in the
   documented waiver list).
2. Plant a violation: in any module, add `import { XRepository } from
   '../<other-module>/repositories/x.repository'`.
3. Re-run `npm run boundaries` → **expect: FAILS**, naming the offending import and the rule
   (`no-cross-module-internals`).
4. Replace it with an import from the other module's `public-api.ts`; re-run → **passes**.
5. Revert the experiment.

**Pass**: steps 1 & 4 report 0 violations; step 3 fails with a named import. Boundary rules
and the waiver list are in `backend/.dependency-cruiser.js` (see
[contracts/module-public-api.md](./contracts/module-public-api.md)).

---

## Scenario 2 — Repository-encapsulated data, single-owner collections (Story 2 · SC-002)

**Goal**: no controller/foreign module touches another module's schema; each collection has
one owner.

1. Review the **collection-ownership map** ([data-model.md](./data-model.md)) → **expect:
   every collection maps to exactly one owning module** (100%).
2. `npm run boundaries` (the ruleset also forbids importing another module's `schemas/`) →
   **expect: 0 violations**.
3. Sanity grep: `grep -rE "from '.*/(schemas)/" src/modules --include=*.controller.ts` and
   for foreign-module schema imports → **expect: none** outside the owning module.

**Pass**: ownership map is complete and single-owner; no foreign schema/model imports.

---

## Scenario 3 — Domain events + transactional outbox: the Exam→ranking pilot (Story 3 · SC-005)

**Goal**: completing an exam emits `ExamCompleted` atomically via the outbox; the ranking
handler awards points/tier; delivery is exactly-once across a crash.

1. Confirm decoupling: `grep -rn "ranking" src/modules/exams --include=*.ts` → **expect: no
   direct import of `RankingService`/`RankingModule`** (replaced by the event).
2. Complete a mock exam through the API (submit an attempt for a signed-in user).
3. Assert **atomic write**: the `outbox` collection has exactly **one** `ExamCompleted` row
   for that attempt, created in the same transaction as the attempt result (kill the process
   immediately after submit, before the poller runs, then inspect: either both the result and
   the outbox row exist, or neither).
4. Restart / let the poller run → the ranking handler consumes `ExamCompleted`, awards points
   and updates tier (point+tier in one transaction, ADR-007). Verify the user's
   `user_ranking_profile` and a `point_transaction` row.
5. **Crash/exactly-once**: force redelivery (e.g., leave the outbox row `pending`, or replay).
   → **expect: points applied exactly once** (dedup via `processed_events` unique
   `{handler,eventId}`).

**Pass**: one atomic `ExamCompleted`; points/tier updated once even under redelivery; exams
no longer imports ranking. Event & outbox shapes: [contracts/domain-events.md](./contracts/domain-events.md),
[contracts/outbox-and-idempotency.md](./contracts/outbox-and-idempotency.md).

---

## Scenario 4 — Idempotent commands + correlation id (Story 4 · SC-004, SC-006)

**Goal**: retried commands apply once; one correlation id flows through logs and events.

1. Pick a state-changing endpoint that requires idempotency (see
   [contracts/outbox-and-idempotency.md](./contracts/outbox-and-idempotency.md)). Send it **twice** with the same
   `Idempotency-Key: <uuid>` header.
   → **expect**: the effect is applied **once**; both responses are identical (second served
   from `idempotency_keys`).
2. Send the same command with a **new** key → applies again (proves the key, not the payload,
   gates it).
3. Trace correlation: make one request, note the `X-Request-ID` response header, then grep
   logs for that id → **expect** it appears on the request log, downstream service logs, and
   in the emitted event's `correlationId` field (identical everywhere).

**Pass**: single effect for a repeated key; correlation id consistent across log lines and
the event payload.

---

## Scenario 5 — External contracts are frozen (Story 5 · SC-003)

**Goal**: the refactor changes no client-visible contract.

1. Run the contract snapshot test: `npm run test:contract` _(added by implementation)_ →
   compares the current OpenAPI JSON (from Swagger) + the Socket.IO event catalog against the
   committed golden → **expect: empty diff / PASS** after the refactor.
2. Negative check: change any endpoint's response shape → `npm run test:contract` **FAILS**
   until the golden is intentionally regenerated (a deliberate, reviewed act).

**Pass**: snapshot matches with no client change required. Approach:
[contracts/external-contract-snapshot.md](./contracts/external-contract-snapshot.md).

---

## Regression gate (all stories · SC-008)

Run the full merge gate — **all must be green**:

```bash
npm run lint
npm run test          # unit + integration
npm run boundaries    # (added) module-boundary gate
npm run test:contract # (added) frozen external contracts
npm run test:cov      # coverage must not regress vs. baseline
```

**Pass**: lint + type-check + tests + boundaries + contract snapshot all green; coverage on
touched modules ≥ baseline (SC-008); no `mini-app`/`mobile-app` change required.
