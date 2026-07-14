# Phase 0 — Research & Decisions: Backend Extraction-Readiness Refactor

**Feature**: [spec.md](./spec.md) · **Plan**: [plan.md](./plan.md) · **Date**: 2026-07-05

All decisions below are settled; **no NEEDS CLARIFICATION remains**. Facts are verified
against the `backend` submodule (`main` @ v1.1.1).

---

## 1. Module-boundary enforcement tool

- **Decision:** Use **`dependency-cruiser`** (dev dependency) as the CI boundary gate. Rules
  forbid any import that reaches into another module's internals (`repositories/`,
  `schemas/`, `services/`, or any file other than the module's public surface); the only
  permitted cross-module import target is each module's **`public-api.ts`** barrel. Add an
  ESLint `no-restricted-imports` rule for the same paths to give editor-time feedback.
  Pre-existing violations that cannot be fixed immediately go into an explicit, commented
  **waiver allow-list** inside `.dependency-cruiser.js`.
- **Rationale:** Path-based rules map cleanly onto the `src/modules/<module>` layout;
  `dependency-cruiser` runs as a standalone CI step (fits the existing `npm` + ESLint + Jest
  gate), produces a violation report naming the offending import, and can render a dependency
  graph for audits — all without changing the build system.
- **Alternatives considered:** `eslint-plugin-boundaries` (element-type model works, but the
  module→module ruleset and graph output are clearer in dependency-cruiser); **Nx** (would
  impose a new build/workspace system — far too invasive for one submodule); convention-only
  (erodes silently; reviewers miss deep imports).

## 2. Module public surface

- **Decision:** Each module exposes a single **`public-api.ts`** that exports only its
  service interface(s) and the DTOs/event types other modules are allowed to use. Everything
  else (repositories, schemas, internal services, controllers) stays unexported and is
  unreachable from outside the module.
- **Rationale:** A curated surface is the in-process analogue of a service's public contract;
  it makes "what other modules may depend on" explicit and is exactly what the
  dependency-cruiser rule keys on. It also becomes the natural seam when the module is later
  extracted (the `public-api` maps to the service's API/client).
- **Alternatives considered:** A barrel `index.ts` that re-exports everything (defeats the
  purpose — internals leak); TS project references (heavier build wiring, doesn't express
  intent as clearly, and doesn't gate at review time).

## 3. Domain events + transactional outbox on MongoDB

- **Decision:** Producers write the domain state change **and** an `outbox` document inside
  one `session.withTransaction(...)` — reusing the transaction pattern the `ranking` module
  already uses. A **polling dispatcher** built on the already-present `@nestjs/schedule`
  reads `pending` outbox rows, delivers each to an in-process handler registry behind a
  broker-agnostic **`EventRelay` port**, and marks them `dispatched`. Delivery is
  **at-least-once**.
- **Rationale:** The outbox guarantees the event and the state change commit atomically (no
  lost events on a crash between DB write and publish) — the core requirement (FR-009). It
  needs no new infrastructure: transactions and the scheduler already exist. The `EventRelay`
  port means the same producers work unchanged when a real broker is introduced at extraction
  time (FR-011, SAD ADR-003) — only the relay implementation swaps.
- **Alternatives considered:** MongoDB **change streams** to tail the outbox (lower latency
  but more operational complexity and cursor/resume handling — deferred, can replace polling
  later behind the same port); **`@nestjs/event-emitter` alone** (in-memory, not durable or
  atomic — events vanish on crash); **dual-write** (emit after commit without an outbox —
  loses events if the process dies between the two writes).

## 4. In-process delivery + deduplication

- **Decision:** The dispatcher routes each event to handlers via a **registry keyed by event
  type**. Handlers must be idempotent; duplicate delivery is absorbed by a **`processed_events`
  collection with a unique index on `{handler, eventId}`** — a handler that has already
  processed an event id is a no-op.
- **Rationale:** At-least-once delivery makes duplicates normal, so dedup must live at the
  consumer. A unique-index insert is a cheap, correct guard and mirrors how a future broker's
  consumers will behave.
- **Alternatives considered:** Rely solely on consumer-native idempotency (fragile — every
  handler must re-derive it; easy to get wrong); exactly-once delivery (not achievable with a
  simple poller — deliberately not attempted).

## 5. Idempotency keys

- **Decision:** State-changing commands accept an **`Idempotency-Key`** header. An
  interceptor checks an **`idempotency_keys`** collection (unique index on
  `key + route [+ user]`, TTL-expired); on a hit it returns the stored response, on a miss it
  processes and stores the outcome. Idempotency is **required for designated critical
  commands** (e.g., anything that awards points or, later, initiates payment) and available
  for the rest.
- **Rationale:** A standard, transport-level idempotency mechanism makes retries safe —
  the prerequisite for at-least-once event flows and future cross-service calls (FR-012). A
  unique index + TTL is simple and self-cleaning.
- **Alternatives considered:** Natural/business keys only (works for some commands, not a
  general mechanism); no idempotency (rejected — retries double-apply effects such as double
  points).

## 6. Correlation-id propagation

- **Decision:** Add **`nestjs-cls`** (AsyncLocalStorage). Seed the CLS context from the
  **existing `RequestIdMiddleware`** id (`x-request-id`). Include the correlation id in the
  Winston log format and in every outbox event's `correlationId` field so it flows request →
  service calls → events → logs.
- **Rationale:** The id is already generated at the edge; CLS carries it implicitly across
  async calls without threading a parameter through 24 modules. It makes cross-boundary flows
  traceable now and after extraction (FR-013).
- **Alternatives considered:** Manual parameter threading (invasive, error-prone at scale);
  a hand-rolled AsyncLocalStorage wrapper (reinvents `nestjs-cls`, which already integrates
  with Nest lifecycles and interceptors/guards).

## 7. Contract freeze / snapshot

- **Decision:** Keep a **golden snapshot** of the generated **OpenAPI JSON** (Swagger is
  already configured) plus a maintained **Socket.IO event catalog**. A Jest test regenerates
  the current contract and **fails on any diff** against the golden files.
- **Rationale:** The refactor's central guarantee is that external contracts do not change
  (FR-015, SC-003). A golden-file diff is a cheap, automatic regression guard that runs in
  the existing test gate; the OpenAPI doc already exists so the snapshot is nearly free.
- **Alternatives considered:** Pact / consumer-driven contract testing (valuable long-term,
  but heavier to stand up for a freeze-in-place goal); manual review only (not enforceable).

## 8. MongoDB transaction prerequisite

- **Decision:** Rely on the **existing replica set** — multi-document transactions are
  already used by the `ranking` module, so the outbox's atomic write is supported today.
  Document the replica-set requirement for local/dev/CI environments.
- **Rationale:** No new infrastructure is needed; the atomicity guarantee (FR-009) is already
  reachable in every environment that runs the current `ranking` code.
- **Alternatives considered:** Non-transactional dual write (breaks atomicity — the exact
  failure mode the outbox exists to prevent).

## 9. Pilot slice & rollout order

- **Decision:** First vertical slice = **Exam → ranking**. Replace the current **direct**
  `ExamService → RankingService.awardPoints(...)` call with an **`ExamCompleted`** domain
  event written to the outbox; a ranking-side handler consumes it and awards points / updates
  tier atomically (per SAD ADR-007). This simultaneously (a) exercises outbox + idempotency +
  correlation end-to-end and (b) **removes the `exams → ranking` deep import**, proving the
  boundary rule on a real case. Then: establish the shared machinery + `public-api.ts`
  barrels, turn on the boundary gate repo-wide (with waivers), complete the
  collection-ownership map, and adopt events for the next high-value flows.
- **Rationale:** The pilot is a genuine existing coupling and a genuine atomic-write case, so
  it validates every mechanism at once with real code, at low blast radius.
- **Alternatives considered:** Big-bang conversion of all modules at once (high risk, hard to
  review, stalls delivery); machinery-only with no real consumer (wouldn't prove the design).

---

## Open risks / follow-ups

- **Replica set everywhere:** transactions (and thus the atomic outbox write) require a
  MongoDB replica set in **every** environment — local, CI, preview, prod. Must be verified
  in CI setup.
- **Poll interval vs. latency:** the scheduled dispatcher trades latency for simplicity; tune
  the interval, and keep the `EventRelay` port so change streams (or a broker) can replace
  polling later without touching producers.
- **Idempotency adoption is opt-in for existing clients:** contracts are frozen, so the
  `Idempotency-Key` header is optional for current callers; enforce it only on designated
  critical commands and document the expectation for new clients.
- **Ownership disputes:** collections currently touched by more than one module need a single
  owner assigned; the losing side migrates to the owner's `public-api` or to events — track
  as waivered tech debt until resolved.
- **Waiver decay:** the boundary waiver allow-list must be burned down over time, not treated
  as permanent; review it each release.
