# Backend Extraction-Readiness Refactor - Bản tiếng Việt

Đây là bản tiếng Việt có dấu của bộ tài liệu trong
`specs/001-backend-extraction-readiness/`.

Mục tiêu của folder này là giúp đội đọc và triển khai dễ hơn, nhưng vẫn giữ các thuật ngữ
English quan trọng để tránh lệch nghĩa kỹ thuật.

## Nên đọc file nào trước?

1. `spec.md` - hiểu mục tiêu, phạm vi, user story và các yêu cầu bắt buộc.
2. `plan.md` - hiểu hướng triển khai kỹ thuật và các quyết định chính.
3. `research.md` - hiểu lý do chọn công cụ/mẫu thiết kế.
4. `data-model.md` - hiểu các entity mới: `DomainEvent`, `outbox`,
   `processed_events`, `idempotency_keys`, collection ownership.
5. `contracts/` - đọc contract liên quan đến phase đang làm.
6. `tasks.md` - file chính để thực hiện.
7. `quickstart.md` - dùng để validation sau khi implement.
8. `jira-tickets.md` - chỉ dùng nếu cần chia task theo Jira.

## File nào dùng để thực hiện?

Thực hiện theo `tasks.md`.

Thứ tự khuyến nghị:

```text
Phase 1 Setup
-> Phase 3 US1 Enforced module boundaries (MVP)
-> Phase 2 Foundational CLS
-> Phase 5 US3 Exam -> ranking outbox pilot
-> Phase 4 US2 data ownership
-> Phase 6 US4 idempotency/correlation
-> Phase 7 US5 frozen contracts
-> Phase 8 polish + quickstart validation
```

Lý do: `US1` chỉ cần Setup và là MVP, giúp chặn coupling mới sớm nhất. `US3` cần CLS,
nên làm Foundational trước khi làm outbox pilot.

## Thuật ngữ giữ tiếng Anh

Xem `glossary.md`.

