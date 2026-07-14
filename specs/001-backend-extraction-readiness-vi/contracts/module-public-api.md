# Contract: Module Public API (boundary)

**Phục vụ**: Story 1 (FR-001...FR-004), Story 2 (FR-007)

## Rule

Mỗi domain module dưới `src/modules/<module>/` expose **đúng một** public entry point -
`public-api.ts`. Bất kỳ module nào khác MUST import **chỉ** từ file đó:

```ts
// ALLOWED
import { RankingService, POINTS_AWARDED } from 'src/modules/ranking/public-api';

// FORBIDDEN - deep import vào internals của module khác
import { PointTransactionRepository } from 'src/modules/ranking/repositories/point-transaction.repository';
import { UserRankingProfile } from 'src/modules/ranking/schemas/user-ranking-profile.schema';
```

Deep imports xuyên modules sẽ fail `dependency-cruiser` gate và block merge.

## `public-api.ts` MAY export gì

| Được phép | Ghi chú |
|-----------|---------|
| Service **interface(s)** / injectable service class(es) dành cho cross-module use | Sanctioned call surface |
| Shared **DTOs** / view types được module khác consume | Read-only shapes |
| **Domain-event type definitions** mà module này produce | Để consumers type handlers |
| Nest **providers/tokens** cần để inject các phần trên | Ví dụ DI tokens |

## `public-api.ts` MUST NOT export gì

- Mongoose **schemas / models / documents**
- **Repositories** hoặc bất kỳ data-access class nào
- **Internal** services, helpers, controllers, hoặc config không nhằm reuse

## Ownership & consumption

- Một module không bao giờ chạm trực tiếp data của module khác; cross-module data đến qua
  **service interface** mà owner export hoặc qua một emitted **domain event** (xem
  [domain-events.md](./domain-events.md)).
- Trong folder của chính nó, một module import internals tự do (không cần `public-api.ts`
  cho intra-module imports).

## Waivers (allow-list)

Các exception hợp lệ, tạm thời nằm trong một `dependency-cruiser` allow-list rõ ràng, mỗi
exception có: offending edge, reason, owner, và target removal date. Không có silent
exceptions - một undocumented cross-boundary import là build failure, không phải judgment
call trong review.

## Enforcement

- **CI gate:** rule `dependency-cruiser` `no-cross-module-internals` - cấm
  `src/modules/A/**` -> `src/modules/B/**` trừ khi target path là `B/public-api.ts`.
- **Editor feedback:** ESLint `no-restricted-imports` mirror rule để có signal nhanh ở
  local (không authoritative; CI mới là gate).
- **Baseline:** ở lần chạy đầu, mọi pre-existing violation được xóa hoặc waived (FR-004).
  Seed violation đã biết: `exams` -> `ranking` deep import (được resolve bởi pilot event
  slice).

