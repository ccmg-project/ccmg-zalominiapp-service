# Contract: External Contract Snapshot (freeze & verify)

**Phục vụ**: Story 5 (FR-015, FR-016), Success Criterion SC-003

Refactor này **behavior-preserving**: public REST và Socket.IO contracts không được đổi và
không client nào (`mini-app`, `mobile-app`) phải sửa. Contract này định nghĩa cách việc đó
được **verify tự động**.

## What is frozen

| Surface | Source of truth | Snapshot artifact |
|---------|-----------------|-------------------|
| REST API | Generated **OpenAPI JSON** (`@nestjs/swagger`, đã configure tại `/api-docs`) | `test/contract/openapi.snapshot.json` (golden) |
| Real-time | Maintained **Socket.IO event catalog** (event names + payload shapes) | `test/contract/socket-events.snapshot.json` (golden) |

## Verification (CI gate)

1. Một Jest test build OpenAPI document hiện tại (cùng builder với `main.ts`) và compare
   với golden snapshot.
2. Test thứ hai compare Socket.IO event catalog hiện tại với golden snapshot của nó.
3. **Bất kỳ diff nào cũng fail CI.** Request/response shapes, status codes, và event
   names/payloads phải byte-stable xuyên suốt refactor.

## Intentional changes

Vì feature này cấm external contract changes (FR-015), golden files **không nên** đổi trong
feature này. Nếu một feature *tương lai* đổi contract hợp lệ, golden snapshot được
regenerate **trong PR đó**, review như contract change, và coordinate với cả hai clients
theo Constitution §III (contract-first, additive-first, versioned breaking changes).

## Scope note

Internal edge cross-cutting concerns (validation, response envelope, error format, auth
guards, rate limiting, correlation-id injection) có thể được **refactor/centralize** tự do
(FR-016) **miễn là** snapshots này vẫn identical - đó là định nghĩa của "gateway-ready
without client impact."

