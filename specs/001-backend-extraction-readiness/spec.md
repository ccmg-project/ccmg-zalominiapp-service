# Feature Specification: Backend Extraction-Readiness Refactor

**Feature Branch**: `001-backend-extraction-readiness`

**Created**: 2026-07-05

**Status**: Draft

**Input**: User description: "Refactor backend to prepare for service extraction, as mentioned in SAD §3.1"

> **Nature of this feature.** This is a **behavior-preserving internal refactor** of the  
> `backend` submodule, not a user-facing feature. Its "users" are the **engineering team**  
> and the running system. The goal is to make the NestJS modular monolith **cheap and safe  
> to split into services later** (per [SAD §3.1 — Extraction-readiness discipline](../../q-broker-docs/en/architecture/sad.md)),  
> while the product stays a modular monolith today (monolith-first; extract on trigger).  
> **No external API or Socket.IO contract may change** and no client (`mini-app`, 
> `mobile-app`) may require modification.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Enforced module boundaries (Priority: P1)

As an engineer, when I change or add backend code, cross-module coupling is prevented
automatically, so each domain module stays independently extractable.

**Why this priority**: Boundary discipline is the single biggest lever that turns a future
extraction into a mechanical move instead of a rewrite. Everything else builds on it, and
it stops new coupling from accruing while the rest of the work proceeds.

**Independent Test**: Introduce a deliberate import from one module into another module's
internals (repository/schema/internal file) on a branch; CI fails with a boundary
violation. Import via the target module's public service interface instead; CI passes.
Delivers value on its own even if no other story ships.

**Acceptance Scenarios**:

1. **Given** module A needs data owned by module B, **When** A calls B only through B's
   published service interface, **Then** the build and boundary check pass.
2. **Given** a pull request adds a cross-module import of another module's repository or
   schema, **When** CI runs, **Then** the boundary check fails and blocks merge with a
   message naming the offending import.
3. **Given** the current codebase, **When** the boundary check first runs, **Then** every
   pre-existing violation is either removed or recorded in an explicit, justified waiver
   list (no silent exceptions).

---

### User Story 2 - Repository-encapsulated data with single-owner collections (Priority: P2)

As an engineer, all database access for a module goes through that module's repository
layer, and every collection has exactly one owning module, so a future
database-per-service split is a data move rather than a code rewrite.

**Why this priority**: Data ownership is the second precondition for extraction. Without
it, splitting a service means untangling shared collections under pressure.

**Independent Test**: Search the codebase for any controller or foreign module referencing
another module's Mongoose model/schema directly — there are none; a documented
collection-ownership map lists exactly one owner per collection.

**Acceptance Scenarios**:

1. **Given** any module, **When** it reads or writes persistent data, **Then** it does so
   only through its own repository layer (no direct model access from controllers or
   foreign modules).
2. **Given** the set of database collections, **When** the ownership map is reviewed,
   **Then** each collection maps to exactly one owning module.
3. **Given** a module needs data owned by another, **When** it obtains that data, **Then**
   it uses the owner's service interface (or an emitted domain event), never a direct
   query against the owner's collection.

---

### User Story 3 - Domain events with a transactional outbox (Priority: P3)

As the system, when a meaningful state change happens, a domain event is recorded
atomically with that change and delivered to interested modules in-process, so the same
producers will work unchanged once a real message broker is introduced at extraction time.

**Why this priority**: Event-driven decoupling is what lets extracted services collaborate
without synchronous coupling. Doing it in-process now (with an outbox) is cheap and makes
the future broker a drop-in. The **Exam-completed → points/tier** flow is the ideal first
vertical slice, because the `ranking` module already exists and its point award must be
atomic.

**Independent Test**: Complete a mock exam; verify a single `ExamCompleted` event row is
written in the same transaction as the attempt result, the in-process dispatcher delivers
it to the ranking consumer, points/tier update, and simulating a crash between write and
dispatch still results in exactly-once effective processing on restart.

**Acceptance Scenarios**:

1. **Given** a qualifying state change, **When** it is committed, **Then** its domain event
   is written to the outbox in the **same database transaction** (either both persist or
   neither does).
2. **Given** outbox events exist, **When** the in-process dispatcher runs, **Then**
   subscribers receive them at least once and handle them idempotently (no double effects).
3. **Given** the outbox and dispatcher, **When** reviewed, **Then** their record shape and
   interface are broker-agnostic, so an external broker can be added later without changing
   any event producer.

---

### User Story 4 - Idempotent commands and end-to-end correlation ids (Priority: P4)

As the system, state-changing commands can be safely retried without duplicating effects,
and every request carries a correlation id through service calls, events, and logs, so
event-driven and cross-service flows behave correctly after extraction.

**Why this priority**: Retries and traceability are prerequisites for at-least-once event
delivery and for debugging across process boundaries. A correlation-id mechanism already
exists at the edge (`RequestIdMiddleware`); this story extends it and adds idempotency.

**Independent Test**: Send the same state-changing command twice with the same idempotency
key; the effect is applied once. Inspect logs and the emitted event for a single request;
the correlation id is present and identical across the request log, downstream calls, and
the event payload.

**Acceptance Scenarios**:

1. **Given** a state-changing command with an idempotency key, **When** it is received more
   than once with the same key, **Then** the effect is applied exactly once and both
   responses are consistent.
2. **Given** an incoming request, **When** it is processed, **Then** a correlation/request
   id is present and propagated to inner service calls, emitted domain events, and all
   related log lines.
3. **Given** a domain event, **When** a consumer receives it more than once, **Then** the
   consumer deduplicates by event id and applies the effect once.

---

### User Story 5 - Gateway/BFF-ready edge with unchanged contracts (Priority: P5)

As an engineer, the edge cross-cutting concerns stay centralized and the external contracts
stay identical, so a real API gateway can be placed in front later without any client change.

**Why this priority**: Keeping the edge gateway-shaped and the contracts frozen protects
the clients and makes the eventual gateway a transparent insertion. It is last only because
the edge is already close to this shape today.

**Independent Test**: Generate a contract snapshot (REST + Socket.IO) before and after the
refactor; the diff is empty. Confirm validation, response envelope, error format, auth
guards, rate limiting, and request-id remain centralized at the edge.

**Acceptance Scenarios**:

1. **Given** the external REST and Socket.IO contracts, **When** compared before and after
   the refactor, **Then** request/response shapes, status codes, and event names/payloads
   are unchanged.
2. **Given** the edge, **When** reviewed, **Then** validation, response envelope, error
   formatting, authentication/authorization, rate limiting, and correlation-id injection
   are applied centrally (not scattered per module), ready for a gateway to front them.

---

### Edge Cases

- **Cyclic dependency** between two modules → resolved via a domain event or a shared
  kernel, never a direct cross-module import.
- **Cross-module read that cannot yet be an event** → permitted only through the owner's
  service interface and recorded as tracked tech debt with an owner.
- **A collection currently accessed by multiple modules** → assigned a single owning
  module; other modules migrate to that owner's interface or to events.
- **Outbox dispatcher crashes mid-delivery** → at-least-once delivery plus idempotent
  consumers guarantee no lost or double-applied effects.
- **State-changing command arrives without an idempotency key** → behavior is explicit and
  documented (required for designated critical commands; safe default otherwise).
- **Legacy endpoint relying on a cross-module database join** → refactored to a service
  call; if performance-critical, the trade-off is documented rather than left as a hidden
  cross-module query.

## Requirements *(mandatory)*

### Functional Requirements

**Module boundaries (Story 1)**

- **FR-001**: Backend modules MUST interact only through a module's **published public
  interface** (its service/API surface); importing another module's repository, schema, or
  internal files is prohibited.
- **FR-002**: Each module MUST expose an explicit public surface that other modules consume;
  internal implementation MUST NOT be reachable from outside the module.
- **FR-003**: An **automated boundary check** MUST run in CI and fail the build when a
  cross-module boundary violation is introduced.
- **FR-004**: All pre-existing boundary violations MUST be either removed or captured in an
  explicit, justified waiver list; no undocumented exceptions may remain.

**Data ownership (Story 2)**

- **FR-005**: All persistent data access MUST go through the owning module's repository
  layer; controllers and foreign modules MUST NOT reference another module's data
  model/schema directly.
- **FR-006**: Every database collection MUST have exactly **one owning module**, recorded in
  a documented collection-ownership map.
- **FR-007**: Cross-module data needs MUST be satisfied via the owner's service interface or
  an emitted domain event — never a direct query against a collection the module does not own.

**Domain events + outbox (Story 3)**

- **FR-008**: Meaningful state changes MUST emit named **domain events** (starting with a
  defined initial set aligned to the SAD event catalogue, e.g. `ExamCompleted`,
  `PointsAwarded`, `TierChanged`).
- **FR-009**: A domain event MUST be persisted to a **transactional outbox in the same
  database transaction** as the state change it describes (atomic — both commit or neither).
- **FR-010**: An **in-process dispatcher** MUST deliver outbox events to in-process
  subscribers with **at-least-once** delivery; subscribers MUST handle events idempotently.
- **FR-011**: The outbox record shape and dispatcher interface MUST be **broker-agnostic**,
  so an external message broker can later be introduced without changing event producers.

**Idempotency + correlation (Story 4)**

- **FR-012**: State-changing commands MUST accept and honor an **idempotency key** such that
  repeated delivery with the same key applies the effect exactly once.
- **FR-013**: A **correlation/request id** MUST be generated at the edge and propagated
  through inner service calls, emitted domain events, and all related log entries. (The
  existing `RequestIdMiddleware` satisfies edge generation; this requirement covers
  propagation and inclusion in events.)
- **FR-014**: Event consumers MUST **deduplicate by event id** so redelivery does not
  double-apply effects.

**Edge & contract preservation (Story 5, cross-cutting)**

- **FR-015**: The refactor MUST be **behavior-preserving**: external REST request/response
  shapes and status codes, and Socket.IO event names/payloads, MUST remain unchanged; no
  client change may be required.
- **FR-016**: Edge cross-cutting concerns (input validation, response envelope, error
  format, authentication/authorization guards, rate limiting, correlation-id injection)
  MUST remain **centralized** and gateway-frontable.

**Quality gates (cross-cutting, per Constitution)**

- **FR-017**: TypeScript strictness and runtime validation at boundaries MUST be preserved
  (Constitution §II); no relaxation is introduced by the refactor.
- **FR-018**: Automated test coverage on touched modules MUST NOT regress; boundary,
  outbox-atomicity, idempotency, and contract-snapshot behaviors MUST be covered by tests
  (Constitution §IV).
- **FR-019**: The refactor MUST NOT introduce a message broker, API gateway product, or
  physical database split now; those are deferred to extraction time (SAD ADR-002/003/004).

### Key Entities *(conceptual — no implementation)*

- **Module**: A bounded domain unit with a single published public interface, internal
  implementation, and a set of owned collections.
- **Public service interface**: The only sanctioned way one module invokes another.
- **Collection-ownership map**: The documented mapping of each database collection to its
  single owning module.
- **Domain event**: A named record of a meaningful state change, consumed by other modules.
- **Outbox record**: A persisted, broker-agnostic representation of a domain event written
  atomically with its state change and awaiting dispatch.
- **Idempotency key**: A client/command-supplied token that makes a state-changing command
  safely repeatable.
- **Correlation id**: A per-request identifier propagated across calls, events, and logs.
- **Boundary waiver**: An explicit, justified, time-boxed exception to a boundary rule.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: **Zero** cross-module boundary violations remain unaddressed — CI reports 0
  violations outside the explicit waiver list.
- **SC-002**: **100%** of database collections have exactly one documented owning module.
- **SC-003**: **Zero** client-visible contract changes — the before/after REST + Socket.IO
  contract snapshot diff is empty and all existing API/e2e tests pass unmodified.
- **SC-004**: A repeated state-changing command with the same idempotency key produces a
  single effect in **100%** of tested critical commands (no duplicate side effects).
- **SC-005**: For qualifying state changes, **100%** persist their domain event atomically
  via the outbox, with **no event lost** when a crash is simulated between the state write
  and dispatch.
- **SC-006**: A correlation id is present in **100%** of request logs for exercised flows and
  appears identically in the resulting emitted events.
- **SC-007**: A pilot "extraction dry-run" of one seam (e.g., Notification, Media, or the
  `ranking` module) can be scoped as configuration + data movement with **no business-logic
  rewrite** required — demonstrating extraction cost measured in days, not weeks.
- **SC-008**: Test coverage on every touched module is **equal to or higher than** its
  pre-refactor coverage.

## Assumptions

- **Behavior-preserving, no new features.** This refactor adds no user-facing capability;
  its value is future extraction-readiness, maintainability, and preserved behavior.
- **Scope is the `backend` submodule only.** `mini-app` and `mobile-app` are unaffected
  because contracts do not change (Constitution §III).
- **Correlation id already partly exists.** The backend already has `RequestIdMiddleware`
  (edge-level correlation id); scope focuses on propagation into events, idempotency,
  outbox, boundaries, and data ownership.
- **No external broker or gateway now.** Domain events run through an in-process dispatcher
  plus a transactional outbox; a real broker/gateway is deferred to extraction time per SAD
  ADR-003/004.
- **Good starting point.** Modules already live under `src/modules/<module>` with a
  controller / service / repository / schema layering and typed `src/config/`; this refactor
  hardens and enforces that structure rather than introducing it.
- **Incremental rollout is acceptable.** Shared building blocks (boundary check,
  collection-ownership map, outbox + in-process dispatcher, idempotency + correlation
  utilities) are established first; boundary and repository rules are then enforced
  repo-wide, and event/outbox/idempotency adoption starts with the highest-value vertical
  slice — the **Exam-completed → points/tier** flow (the `ranking` module already exists).
- **Enforcement mechanism chosen at planning time.** The requirement is that the boundary
  check is automated in CI; the specific tooling is a `/speckit-plan` decision.

## Dependencies

- **SAD §3.1** (source of this feature) and **§4.4/§4.5** (target event + outbox shape),
  **§8** (extraction order) — [architecture doc](../../q-broker-docs/en/architecture/sad.md).
- **Constitution**: §I (module/submodule boundaries), §II (TypeScript strictness + runtime
  validation), §III (contract-first — no breaking changes), §IV (test discipline), §V
  (quality gates).

## Out of Scope

- Actually splitting the monolith into microservices, or standing up a real message broker
  or API gateway product.
- Physically splitting the database (database-per-service) or migrating collections across
  clusters.
- Any change to client applications, external API/Socket.IO contracts, or product behavior.
- New product features, and performance optimization beyond preserving current parity.
