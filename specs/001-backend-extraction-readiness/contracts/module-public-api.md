# Contract: Module Public API (boundary)

**Serves**: Story 1 (FR-001…FR-004), Story 2 (FR-007)

## Rule

Every domain module under `src/modules/<module>/` exposes **exactly one** public entry
point — `public-api.ts`. Any other module MUST import **only** from that file:

```ts
// ALLOWED
import { RankingService, POINTS_AWARDED } from 'src/modules/ranking/public-api';

// FORBIDDEN — deep import into another module's internals
import { PointTransactionRepository } from 'src/modules/ranking/repositories/point-transaction.repository';
import { UserRankingProfile } from 'src/modules/ranking/schemas/user-ranking-profile.schema';
```

Deep imports across modules fail the `dependency-cruiser` gate and block merge.

## What `public-api.ts` MAY export

| Allowed | Notes |
|---------|-------|
| Service **interface(s)** / injectable service class(es) meant for cross-module use | The sanctioned call surface |
| Shared **DTOs** / view types consumed by other modules | Read-only shapes |
| **Domain-event type definitions** this module produces | So consumers type their handlers |
| Nest **providers/tokens** needed to inject the above | e.g. DI tokens |

## What `public-api.ts` MUST NOT export

- Mongoose **schemas / models / documents**
- **Repositories** or any data-access class
- **Internal** services, helpers, controllers, or config not intended for reuse

## Ownership & consumption

- A module never reaches another module's data directly; cross-module data comes via the
  owner's exported **service interface** or an emitted **domain event** (see
  [domain-events.md](./domain-events.md)).
- Within its own folder a module imports its internals freely (no `public-api.ts` needed
  for intra-module imports).

## Waivers (allow-list)

Legitimate, temporary exceptions live in an explicit `dependency-cruiser` allow-list, each
with: offending edge, reason, owner, and target removal date. No silent exceptions — an
undocumented cross-boundary import is a build failure, not a review judgment call.

## Enforcement

- **CI gate:** `dependency-cruiser` rule `no-cross-module-internals` — forbid
  `src/modules/A/**` → `src/modules/B/**` unless the target path is `B/public-api.ts`.
- **Editor feedback:** ESLint `no-restricted-imports` mirrors the rule for fast local
  signal (non-authoritative; CI is the gate).
- **Baseline:** on first run, every pre-existing violation is removed or waived (FR-004).
  Known seed violation: `exams` → `ranking` deep import (resolved by the pilot event slice).
