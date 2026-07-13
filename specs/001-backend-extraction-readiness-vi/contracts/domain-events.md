# Contract: Domain Events (envelope + catalog)

**Phục vụ**: Story 3 (FR-008...FR-011), Story 4 (FR-014)

## Envelope

Mọi domain event dùng chung một envelope. Payload là event-specific; envelope fields cố định.

| Field | Type | Ghi chú |
|-------|------|---------|
| `eventId` | string (UUID) | Unique per event; consumers **dedup bằng field này** |
| `type` | string | Event name, PascalCase past-tense (xem catalog) |
| `version` | int | Schema version; bắt đầu từ `1`; additive evolution |
| `occurredAt` | ISO-8601 datetime | Khi state change commit |
| `aggregateType` | string | Ví dụ `Exam`, `User` |
| `aggregateId` | string | ID của aggregate |
| `correlationId` | string | Propagated request id (xem [outbox-and-idempotency.md](./outbox-and-idempotency.md)) |
| `payload` | object | Event-specific fields bên dưới |

## Naming convention

PascalCase, past-tense, `<Aggregate><Fact>` - ví dụ `ExamCompleted`, `PointsAwarded`.

## Delivery rules

- **At-least-once** delivery từ outbox dispatcher.
- **Consumers MUST be idempotent** và **dedup by `eventId`** (qua `processed_events`,
  unique trên `{handler, eventId}`).
- Producers không bao giờ gọi trực tiếp consumer module; producers emit event (loại bỏ
  cross-module coupling - xem [module-public-api.md](./module-public-api.md)).

## Initial catalog

| Event | Producer | Consumer(s) | Payload (key fields) |
|-------|----------|-------------|----------------------|
| **`ExamCompleted`** *pilot* | `exams` | `ranking` | `userId`, `examId`, `attemptId`, `score`, `percent`, `passed` |
| `AnswerAnsweredWrong` | `exams` | `wrong-questions` | `userId`, `questionId`, `attemptId` |
| `LessonCompleted` | `lessons` | `ranking` | `userId`, `lessonId`, `kind` (video/interactive) |
| `PracticeCompleted` | `bookmarks`/practice | `ranking` | `userId`, `topicId`, `correctCount` |
| `PointsAwarded` | `ranking` | `notifications` | `userId`, `points`, `reason`, `totalPoints` |
| `TierChanged` | `ranking` | `notifications` | `userId`, `fromTier`, `toTier`, `totalPoints` |

**Pilot slice:** `ExamCompleted` thay thế direct call hiện tại
`ExamService -> RankingService.awardPoints()`. `ranking` consume event này và apply
points + tier atomically (một Mongo transaction, theo SAD ADR-007).

## Evolution

Chỉ additive trong cùng một `version`; breaking payload change bump `version` và chạy cả
hai versions cho tới khi mọi consumers migrate. Event **type definitions** được export từ
`public-api.ts` của producer module để consumers type handlers.

