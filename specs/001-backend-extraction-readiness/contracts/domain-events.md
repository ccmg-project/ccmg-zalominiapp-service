# Contract: Domain Events (envelope + catalog)

**Serves**: Story 3 (FR-008…FR-011), Story 4 (FR-014)

## Envelope

Every domain event shares one envelope. Payload is event-specific; envelope fields are fixed.

| Field | Type | Notes |
|-------|------|-------|
| `eventId` | string (UUID) | Unique per event; consumers **dedup by this** |
| `type` | string | Event name, PascalCase past-tense (see catalog) |
| `version` | int | Schema version; starts at `1`; additive evolution |
| `occurredAt` | ISO-8601 datetime | When the state change committed |
| `aggregateType` | string | e.g. `Exam`, `User` |
| `aggregateId` | string | The aggregate's id |
| `correlationId` | string | Propagated request id (see [outbox-and-idempotency.md](./outbox-and-idempotency.md)) |
| `payload` | object | Event-specific fields below |

## Naming convention

PascalCase, past-tense, `<Aggregate><Fact>` — e.g. `ExamCompleted`, `PointsAwarded`.

## Delivery rules

- **At-least-once** delivery from the outbox dispatcher.
- **Consumers MUST be idempotent** and **dedup by `eventId`** (via `processed_events`,
  unique on `{handler, eventId}`).
- Producers never call a consumer module directly; they emit an event (removes cross-module
  coupling — see [module-public-api.md](./module-public-api.md)).

## Initial catalog

| Event | Producer | Consumer(s) | Payload (key fields) |
|-------|----------|-------------|----------------------|
| **`ExamCompleted`** ⭐ *pilot* | `exams` | `ranking` | `userId`, `examId`, `attemptId`, `score`, `percent`, `passed` |
| `AnswerAnsweredWrong` | `exams` | `wrong-questions` | `userId`, `questionId`, `attemptId` |
| `LessonCompleted` | `lessons` | `ranking` | `userId`, `lessonId`, `kind` (video/interactive) |
| `PracticeCompleted` | `bookmarks`/practice | `ranking` | `userId`, `topicId`, `correctCount` |
| `PointsAwarded` | `ranking` | `notifications` | `userId`, `points`, `reason`, `totalPoints` |
| `TierChanged` | `ranking` | `notifications` | `userId`, `fromTier`, `toTier`, `totalPoints` |

⭐ **Pilot slice:** `ExamCompleted` replaces the current direct
`ExamService → RankingService.awardPoints()` call. `ranking` consumes it and applies
points + tier atomically (single Mongo transaction, per SAD ADR-007).

## Evolution

Additive only within a `version`; a breaking payload change bumps `version` and runs both
versions until all consumers migrate. Event **type definitions** are exported from the
producer module's `public-api.ts` so consumers type their handlers.
