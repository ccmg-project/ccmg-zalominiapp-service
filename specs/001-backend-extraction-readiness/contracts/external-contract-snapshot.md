# Contract: External Contract Snapshot (freeze & verify)

**Serves**: Story 5 (FR-015, FR-016), Success Criterion SC-003

The refactor is **behavior-preserving**: the public REST and Socket.IO contracts must not
change and no client (`mini-app`, `mobile-app`) may require modification. This contract
defines how that is **verified automatically**.

## What is frozen

| Surface | Source of truth | Snapshot artifact |
|---------|-----------------|-------------------|
| REST API | Generated **OpenAPI JSON** (`@nestjs/swagger`, already configured at `/api-docs`) | `test/contract/openapi.snapshot.json` (golden) |
| Real-time | Maintained **Socket.IO event catalog** (event names + payload shapes) | `test/contract/socket-events.snapshot.json` (golden) |

## Verification (CI gate)

1. A Jest test builds the current OpenAPI document (same builder as `main.ts`) and compares
   it to the golden snapshot.
2. A second test compares the current Socket.IO event catalog to its golden snapshot.
3. **Any diff fails CI.** Request/response shapes, status codes, and event names/payloads
   must be byte-stable across the refactor.

## Intentional changes

Because this feature forbids external contract changes (FR-015), the golden files should
**not** change during it. If a *future* feature legitimately changes a contract, the golden
snapshot is regenerated **in that PR**, reviewed as a contract change, and coordinated with
both clients per Constitution §III (contract-first, additive-first, versioned breaking
changes).

## Scope note

Internal edge cross-cutting concerns (validation, response envelope, error format, auth
guards, rate limiting, correlation-id injection) may be **refactored/centralized** freely
(FR-016) **as long as** these snapshots stay identical — that is the definition of
"gateway-ready without client impact."
