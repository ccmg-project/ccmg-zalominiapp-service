# Extraction Readiness Audit

## Boundary Waiver Baseline

`npm run boundaries` runs `dependency-cruiser` with error-level module boundary rules,
`tsPreCompilationDeps: true`, and `--ignore-known`.

Current baseline (2026-07-14):

- Total known violations: **0**
- File: `.dependency-cruiser-known-violations.json` = `[]`

Justification for empty baseline: incremental burn-down moved remaining deep imports onto
owner `public-api.ts` surfaces (or removed them). New deep / foreign-schema imports —
including type-only imports — fail CI.

Pilot burn-down completed:

- `exams` / `custom-exams` no longer call `RankingService` on submit; they emit `ExamCompleted` via the transactional outbox.
- Every module exposes `public-api.ts`.
- Residual type-only foreign schema imports in `auth`, `admin-auth`, `wrong-questions`, and `bookmarks` were re-routed through owner public APIs.

Remaining policy:

- Do not add imports into `src/modules/<other-module>/**` unless the target is `public-api.ts`.
- Do not import another module's `schemas/*.schema.ts`; export needed types from the owner public API instead.
- If a legacy violation must temporarily remain, put it in the generated known-violations baseline with PR rationale — prefer fixing over waiving.
