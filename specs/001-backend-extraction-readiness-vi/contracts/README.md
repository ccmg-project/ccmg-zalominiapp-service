# Contracts - Backend Extraction-Readiness Refactor

**Feature**: [spec.md](../spec.md) · **Plan**: [plan.md](../plan.md)

Đây là **internal contracts** - các convention mà refactor thiết lập bên trong submodule
`backend` để service extraction trong tương lai có thể thực hiện theo cách cơ học. Feature
này **preserve external contracts**: public REST + Socket.IO contracts **không** thay đổi.

| Contract | Mục đích | Enforced by |
|----------|----------|-------------|
| [module-public-api.md](./module-public-api.md) | Module boundary: chỉ import qua `public-api.ts` của module | `dependency-cruiser` CI gate + ESLint |
| [domain-events.md](./domain-events.md) | Domain-event envelope + initial catalog | Type definitions + consumer tests |
| [outbox-and-idempotency.md](./outbox-and-idempotency.md) | Transactional outbox, `EventRelay` port, idempotency key, correlation-id propagation | Integration tests (atomicity, replay) |
| [external-contract-snapshot.md](./external-contract-snapshot.md) | Freeze & verify public REST/Socket.IO contracts | Golden-snapshot Jest test trong CI |

**Rule của bộ contract này:** internal contracts (1-4) có thể evolve additively khi refactor
roll out; external contract (5) được **freeze** và bất kỳ diff nào cũng fail CI
(FR-015, SC-003).

