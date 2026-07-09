# Contracts — Backend Extraction-Readiness Refactor

**Feature**: [spec.md](../spec.md) · **Plan**: [plan.md](../plan.md)

These are **internal contracts** — conventions the refactor establishes inside the
`backend` submodule so future service extraction is mechanical. This feature is
**externally contract-preserving**: the public REST + Socket.IO contracts do **not** change.

| Contract | Purpose | Enforced by |
|----------|---------|-------------|
| [module-public-api.md](./module-public-api.md) | Module boundary: import only a module's `public-api.ts` | `dependency-cruiser` CI gate + ESLint |
| [domain-events.md](./domain-events.md) | Domain-event envelope + initial catalog | Type definitions + consumer tests |
| [outbox-and-idempotency.md](./outbox-and-idempotency.md) | Transactional outbox, `EventRelay` port, idempotency key, correlation-id propagation | Integration tests (atomicity, replay) |
| [external-contract-snapshot.md](./external-contract-snapshot.md) | Freeze & verify the public REST/Socket.IO contracts | Golden-snapshot Jest test in CI |

**Rule of the set:** internal contracts (1–4) may evolve additively as the refactor rolls
out; the external contract (5) is **frozen** and any diff fails CI (FR-015, SC-003).
