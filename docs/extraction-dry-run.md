# Extraction Dry Run

## Seam chosen: `ranking`

Date: 2026-07-14

This dry-run evaluates extracting the `ranking` module into a future standalone service
while keeping the modular monolith behavior today. It proves the extraction-readiness
work reduced the job to **configuration + data movement**, not a business-logic rewrite
(SC-007).

## What already exists (no rewrite required)

| Concern | Current state | Extraction action |
| --- | --- | --- |
| Public surface | `src/modules/ranking/public-api.ts` | Keep as the service API boundary |
| Owned collections | `point-transactions`, `ranking-configs`, `user-learning-streaks`, `user-ranking-profiles` | Move these Mongo collections with the service |
| Inbound exam coupling | `ExamCompleted` via transactional outbox | Swap in-process relay for an external broker consumer; **no change to producers** |
| Idempotency | handler dedup via `processed_events` + ranking award keys | Keep store; partition or move with ranking |
| Sync callers still allowed | `auth` / `social-auth` call `RankingService.awardPoints` through public API | Convert to events or HTTP in a follow-up; scoped and listed |

## Effort estimate

| Workstream | Estimate | Notes |
| --- | --- | --- |
| Deploy/config (service skeleton, env, health, auth edge) | 1–2 days | Nest service bootstrap + gateway route |
| Data movement (collection dump/restore + connection string cutover) | 1–2 days | Four ranking-owned collections |
| Transport swap (outbox → broker for `ExamCompleted`) | 0.5–1 day | Producers untouched; relay adapter only |
| Convert remaining public-API sync award calls | 0.5–1 day | Auth/social login bonuses |
| Verification (contract, ranking e2e, points/tier parity) | 1 day | Reuse existing tests as smoke suite |
| **Total** | **~4–7 days** | Confirms extraction cost in days, not weeks |

## Explicit non-goals for this dry-run

- No rewrite of point/tier calculation (`RankingService`).
- No rewrite of exam submit persistence.
- No physical DB split performed in this branch (deferred per FR-019).

## Preflight checklist (run before a real extraction)

- `npm run lint`
- `npm run type-check`
- `npm test`
- `npm run test:architecture`
- `npm run test:events`
- `npm run test:idempotency`
- `npm run boundaries`
- `npm run test:contract`
- `npm run build`

## Boundary / event review

- Confirm `npm run boundaries` is green with an empty known-violations list.
- Confirm exam submit paths emit `ExamCompleted` through the outbox.
- Confirm handlers remain idempotent through `processed_events`.
- Confirm ranking-affecting commands require `Idempotency-Key`.
