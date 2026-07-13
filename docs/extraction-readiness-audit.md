# Extraction Readiness Audit

## Boundary Waiver Baseline

`npm run boundaries` runs `dependency-cruiser` with error-level module boundary rules and `--ignore-known`.
The current legacy waiver baseline is committed in `.dependency-cruiser-known-violations.json`.

Baseline generated on this branch:

- Total known violations: 361
- Cross-module internals: 276
- Foreign schema imports: 85

Justification: these are pre-existing in-process NestJS couplings. They are kept as an explicit waiver baseline so new deep imports fail while the extraction work burns down existing offenders incrementally.

Largest current offender groups:

- `questions`: 40 cross-module internals, 13 foreign schema imports
- `approval`: 39 cross-module internals, 25 foreign schema imports
- `auth`: 30 cross-module internals, 8 foreign schema imports
- `custom-exams`: 27 cross-module internals, 12 foreign schema imports
- `exams`: 14 cross-module internals, 3 foreign schema imports

Pilot burn-down completed in this slice:

- `exams` no longer imports `RankingModule` for standard exam submission scoring.
- `ExamCompleted` is emitted through the outbox and consumed by `ranking`.
- Every module has a `public-api.ts` so future refactors have a stable target surface.

Remaining waiver policy:

- Do not add new imports into `src/modules/<other-module>/**` unless the target is `public-api.ts`.
- Do not import another module's `schemas/*.schema.ts`; route access through the owner module API or a domain event.
- If a legacy violation must remain, keep it in the generated baseline and document the owner/rationale in the PR notes.
