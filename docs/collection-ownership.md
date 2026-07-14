# Collection Ownership

This map is the authoritative baseline for the extraction-readiness refactor.
Each MongoDB collection has exactly one owning module; other modules must access that data through the owner public API or a domain event.

| Collection | Owning module | Notes |
| --- | --- | --- |
| `users` | `users` | Auth/admin-auth read through users public API. |
| `roles` | `roles` | Role metadata. |
| `permissions`, `role-permissions` | `permissions` | Permission registry and role-permission mapping. |
| `user-roles` | `user-roles` | User-role assignment join. |
| `announcements` | `announcements` | Scheduled announcement content. |
| `banners` | `banners` | Scheduled banner content. |
| `bookmarks` | `bookmarks` | User bookmark records. |
| `course-builders` | `course-builder` | Course builder drafts/configuration. |
| `courses` | `courses` | Course aggregate. |
| `custom-exams` | `custom-exams` | Custom exam definitions and attempts. |
| `dictionaries` | `dictionaries` | Dictionary entries and annotations. |
| `essays` | `essays` | Essay content. |
| `exams`, `exam-history` | `exams` | Standard exam definitions and submission history. |
| `lessons` | `lessons` | Lesson content. |
| `notifications` | `notifications` | Notification gateway/log/subscription state. |
| `questions` | `questions` | Question bank. |
| `topics` | `topics` | Topic taxonomy. |
| `tts-abbreviations` | `tts-abbreviations` | TTS replacement rules. |
| `video-ads` | `video-ads` | Scheduled video ad content. |
| `wrong-questions` | `wrong-questions` | User wrong-question review records. |
| `point-transactions` | `ranking` | Ranking points ledger. |
| `ranking-configs` | `ranking` | Ranking thresholds and point rules. |
| `user-learning-streaks` | `ranking` | Learning streak state. |
| `user-ranking-profiles` | `ranking` | User tier and points profile. |
| `change-requests`, `change-target-maps`, `import-batches`, `approval-shared` | `approval` | Approval engine state. |
| `outbox`, `processed-events`, `idempotency-keys` | `common` | Shared platform collections for events and idempotency. |

**Status (2026-07-14):** `.dependency-cruiser-known-violations.json` is empty and
`npm run boundaries` is green with `tsPreCompilationDeps: true`, so foreign schema
imports (including type-only) are blocked. New cross-module data access must go through
the owner `public-api.ts` or a domain event.
