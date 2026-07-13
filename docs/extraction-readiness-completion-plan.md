# Backend Extraction-Readiness Completion Plan

Kế hoạch này dựa trên `specs/001-backend-extraction-readiness/jira-tickets.md` và trạng thái code hiện tại của project.

## Mục Tiêu Cuối

Hoàn tất epic Backend Extraction-Readiness:

- Boundary gate hoạt động, không phát sinh violation mới.
- Waiver cũ được burn down tối đa hoặc có lý do rõ ràng.
- Mỗi collection có một owning module rõ ràng.
- Exam submit và custom exam submit phát domain event qua transactional outbox.
- Ranking xử lý submit qua event handler, không gọi trực tiếp từ `exams` / `custom-exams`.
- State-changing commands quan trọng được bảo vệ bằng `Idempotency-Key`.
- Correlation id đi qua request, log, outbox event và handler.
- REST / Socket.IO contract được freeze bằng snapshot.
- Monitoring, docs, coverage và regression gate đầy đủ.

Final gate:

```bash
npm run lint
npm run type-check
npm test
npm run test:architecture
npm run test:events
npm run test:idempotency
npm run boundaries
npm run test:contract
npm run build
```

## Trạng Thái Hiện Tại

Đã có các thành phần chính:

- `src/common/cls`
- `src/common/events`
- `src/common/idempotency`
- `test/architecture`
- `test/events`
- `test/idempotency`
- `test/contract`
- `docs/collection-ownership.md`
- `docs/edge-architecture.md`
- `docs/extraction-dry-run.md`

Các gate đã được xác nhận pass trong quá trình thực hiện:

```bash
npm run type-check
npm run build
npm test
npm run test:architecture
npm run test:events
npm run test:idempotency
npm run boundaries
npm run test:contract
npm run test:cov
```

Lưu ý về lint:

- `npm run lint` có `--fix`, command có thể tạo format churn lớn trên file legacy.
- Lint no-fix hiện còn lỗi Prettier baseline cũ, nên cần một task format riêng nếu muốn làm sạch toàn bộ.

## Cập Nhật Đã Hoàn Thành 2026-07-10

### Outbox và Ranking

- `ExamService.submitExam` ghi `ExamCompleted` qua transactional outbox.
- `CustomExamService.submit` ghi `ExamCompleted` trong cùng transaction với `exam_history` và xóa custom exam đã nộp.
- `exams` và `custom-exams` không còn gọi trực tiếp `RankingService` trong luồng submit.
- Ranking handler cộng `MOCK_EXAM_SUBMIT`.
- Ranking handler vẫn cộng riêng `CORRECT_QUESTION` cho custom exam khi có câu đúng.
- Thêm test cho custom exam submit và ranking handler.

### Monitoring Outbox

Đã thêm metrics và alert rules:

- `outbox_pending_total`
- `outbox_failed_total`
- `outbox_aged_pending_total`

File liên quan:

- `src/common/monitoring/metrics.service.ts`
- `src/common/events/outbox-monitoring.service.ts`
- `src/common/events/outbox-monitoring.service.spec.ts`
- `monitoring/alerts/outbox-alerts.yml`
- `monitoring/prometheus.yml`
- `monitoring/docker-compose.monitoring.yml`
- `monitoring/README.md`

### Deploy Workflow

- `.github/workflows/deploy.yml` đã được sửa để monitoring tarball chỉ extract/start trong block branch `main`.
- Monitoring VPS dùng target `${CONTAINER_NAME}:8001` sau khi render từ `__NODEJS_METRICS_TARGET__`.

### Idempotency

- `POST /v1/exams/:examId/submit` và `POST /v1/custom-exams/submit` yêu cầu `Idempotency-Key`.
- `idempotency_keys` có unique key theo `{ key, route, userId }`.
- TTL hiện là 24 giờ trong schema.
- `idempotency.interceptor.ts` đã có comment tiếng Việt giải thích luồng chính.

### Boundary Burn-down

Đã giảm `.dependency-cruiser-known-violations.json`:

```txt
357 -> 306 -> 232 -> 190 -> 178 -> 170 -> 162 -> 153 -> 151 -> 149 -> 147 -> 145 -> 137 -> 131 -> 125 -> 123 -> 115 -> 113 -> 109 -> 107 -> 99 -> 95 -> 87 -> 78 -> 62 -> 58 -> 54 -> 48 -> 40 -> 28 -> 20 -> 0
```

Các nhóm đã xử lý:

- Chuyển nhiều import decorator/guard/service/module sang owner `public-api.ts`.
- Tách enum `ExamCategory`, `ExamStatus` ra `src/modules/exams/interfaces/exam.enums.ts`.
- Tách enum `Gender`, `AuthProvider`, `UserStatus` ra `src/modules/users/interfaces/user.enums.ts`.
- Bổ sung public API cho `roles`, `user-roles`, `users`, `topics`, `approval`, `dictionaries`, `questions`.
- Sửa metadata schema approval để public API load ổn định hơn:
  - `ChangeRequest`
  - `ImportBatch`
  - `ChangeTargetMap`
- Bỏ model registration trùng trong `AuthModule` và `PermissionModule`.
- Chuyển `UserRepository.getRolesAndPermissions` sang dùng owner repositories thay vì inject foreign models.
- Tách `QuestionSnapshot` / `OptionSnapshot` sang `src/common/schemas/question-snapshot.schema.ts`.
- Bỏ dependency `ExamHistory` không dùng trong `WrongQuestionsService`.
- Chuyển `ExamScoringService` sang dùng `QuestionRepository` thay vì inject trực tiếp `Question` model.
- Tách `ExamRepositoryModule` để module khác dùng `ExamRepository` mà không import toàn bộ `ExamsModule`.
- Chuyển `CoursesModule` / `CourseRepository` sang dùng owner repositories thay vì inject trực tiếp `Exam` và `Question` model.
- Tách `LessonRepositoryModule`, chuyển `TopicsModule` / `TopicRepository` sang dùng `LessonRepository` thay vì inject trực tiếp `Lesson` model.
- Tách enum `QuestionStatus`, `QuestionLanguage`, `QuestionAnnotationField` ra `src/modules/questions/interfaces/question.enums.ts`.
- Chuyển `CustomExamRepository` sang dùng `QuestionRepository` thay vì inject trực tiếp `Question` model.
- Tách `ExamHistoryRepositoryModule` để `custom-exams` tạo lịch sử thi qua owner repository thay vì đăng ký `ExamHistory` schema.
- Export `ExamScoringService` qua `exams/public-api.ts` và chuyển `custom-exams` sang import public API.
- Chuyển `QuestionService`, `QuestionAdminService`, `QuestionUsageService` sang dùng `ExamRepository` / `ExamHistoryRepository` thay vì inject trực tiếp `Exam` và `ExamHistory` model.
- Bỏ `QuestionSchema` khỏi `ExamsModule`, chuyển `ExamAdminService` sang dùng `QuestionRepository`.
- Tách `UserLookupModule` / `UserLookupRepository` để `permissions` kiểm tra user tồn tại mà không inject trực tiếp `User` model hoặc import `UserModule`.
- Tách model-name constants/enums cho approval handlers của `announcements`, `banners`, `video-ads`, `topics`, `lessons`, `dictionaries`, `exams`, `questions`.
- Chuyển approval handlers sang dùng constants/public API thay vì import schema content trực tiếp.
- Tách `QuestionRepositoryModule` và `EssayRepositoryModule`.
- Chuyển `DictionariesModule` / `DictionaryAnnotationService` sang dùng `QuestionRepository` và `EssayRepository` thay vì đăng ký và inject trực tiếp `QuestionSchema` / `EssaySchema`.
- Đổi `QuestionLanguage` trong dictionary schema/service sang type/public API để không kéo schema nội bộ của `questions`.
- Tách `approval-models.ts` trong từng owner module để owner module chủ động export model definitions cho approval.
- Chuyển `ApprovalModule` sang import approval model definitions qua public API thay vì import trực tiếp schema content.

Trạng thái hiện tại:

- `npm run boundaries` pass.
- `.dependency-cruiser-known-violations.json` đã về `[]`.
- `custom-exams` không còn foreign schema/model import sang `questions` hoặc `exams`.
- `dictionaries` không còn foreign schema/model import trực tiếp sang `questions` hoặc `essays`.
- `ApprovalModule` không còn foreign schema/model import trực tiếp sang content modules.

## Việc Còn Lại Theo Phase

### Phase 1: Full Regression Gate

Chạy lại full gate trước khi chốt:

```bash
npm run type-check
npm test
npm run test:architecture
npm run test:events
npm run test:idempotency
npm run boundaries
npm run test:contract
npm run build
```

`npm run lint` cần xử lý riêng vì script hiện tự `--fix`.

### Phase 2: Burn Down Boundary Còn Lại

Ưu tiên tiếp theo:

- Tách owner facade cho foreign schema/model access.
- Không barrel-export schema chỉ để im dependency-cruiser.
- Chỉ đưa service vào public API khi service đó không kéo module side effect nặng.

### Phase 3: Data Ownership

Không còn known boundary violations.

Definition of Done:

- `npm run boundaries` pass.
- `.dependency-cruiser-known-violations.json` về `[]`, hoặc phần còn lại có tài liệu lý do rõ ràng.
- `test/architecture/data-ownership.spec.ts` pass.

### Phase 4: Docs và Quickstart

Cần audit/update:

- `README.md`
- `docs/edge-architecture.md`
- `docs/extraction-dry-run.md`
- `docs/collection-ownership.md`
- `specs/001-backend-extraction-readiness/quickstart.md`

Không tìm thấy folder `q-broker-docs` trong repo hiện tại.

### Phase 5: Coverage

Coverage baseline mới nhất đã ghi nhận sau batch hiện tại:

```txt
All files statements: 27.19%
All files branches:   20.15%
All files functions:  5.69%
All files lines:      26.21%
```

`npm run test:cov` pass.

## Jira Task Tracking

| Story | Trạng thái | Việc còn lại |
| --- | --- | --- |
| QB-1 Setup | Gần xong | Full gate pass trong batch hiện tại |
| QB-2 CLS | Gần xong | Chạy lại CLS/log verification nếu cần |
| QB-3 Boundaries | Xong | `.dependency-cruiser-known-violations.json` đã về `[]` |
| QB-4 Data ownership | Đang làm | Giảm foreign schema/model access |
| QB-5 Outbox | Core xong | Regression gate pass trong batch hiện tại |
| QB-6 Idempotency | Core xong | Chốt TTL docs/config decision |
| QB-7 Contracts | Tests pass gần đây | Audit docs edge |
| QB-8 Polish | Đang làm | Waiver, quickstart, coverage, lint baseline |

## Definition of Done Toàn Epic

- Full final gate pass.
- `npm run boundaries` pass và waiver được burn down hoặc document rõ.
- `npm run test:architecture` pass.
- `npm run test:events` pass.
- `npm run test:idempotency` pass.
- `npm run test:contract` pass.
- `npm run test:cov` đã chạy và coverage được ghi nhận.
- Docs liên quan được cập nhật.
- Outbox metrics/alert có đủ theo T050.
- Quickstart đã được chạy.
- Deploy workflow không còn lỗi monitoring tarball.
