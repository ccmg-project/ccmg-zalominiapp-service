# Extraction Dry Run

Use this checklist before extracting `exams`, `ranking`, or another module into a separate service.

## Preflight

- `npm run lint`
- `npm run type-check`
- `npm test`
- `npm run test:architecture`
- `npm run test:events`
- `npm run test:idempotency`
- `npm run boundaries`
- `npm run test:contract`
- `npm run build`

## Boundary Review

- Confirm no new dependency-cruiser violations were added outside `.dependency-cruiser-known-violations.json`.
- Move easy deep imports to the target module `public-api.ts`.
- Keep complex legacy imports in the waiver baseline with PR rationale.

## Event Review

- Confirm every cross-module write-side integration has a named domain event or remains explicitly waived.
- Confirm outbox rows include `eventId`, `type`, `aggregateType`, `aggregateId`, `version`, `occurredAt`, and `correlationId` when a request id exists.
- Confirm handlers are idempotent through `processed_events` and domain-specific idempotency keys.

## Idempotency Review

- Confirm ranking-affecting commands require `Idempotency-Key`.
- Confirm duplicate completed requests replay the first response.
- Confirm in-progress duplicates and payload hash mismatches return `409`.

## Operations Review

- Watch the outbox monitor log for `failed` and aged `pending` rows.
- Investigate any event stuck beyond `OUTBOX_PENDING_AGE_ALERT_MS`.
- Do not delete outbox rows until consumers have processed them or the retention policy applies.

## Contract Review

- Regenerate snapshots only for intentional public API changes.
- Include REST route and Socket.IO event diffs in the PR notes.
