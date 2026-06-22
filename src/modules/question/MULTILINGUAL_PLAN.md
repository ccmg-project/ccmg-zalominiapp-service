# Question Multilingual Plan

## Summary

Module `question` là điểm bắt đầu của đa ngôn ngữ vì đề thi, luyện đề, câu sai, bookmark, audio và lịch sử bài làm đều phụ thuộc vào nội dung câu hỏi.

Mục tiêu của module này:

- Lưu nội dung câu hỏi theo nhiều ngôn ngữ: `vi`, `en`, `ja`, `ko`, `zh`.
- Không lưu legacy root fields `content`, `options`, `explanation`, `audioKey` trong MongoDB.
- Cho API public render câu hỏi theo `lang`.
- Đảm bảo đáp án đúng không phụ thuộc vào text dịch.
- Chuẩn bị dữ liệu để module `exams` snapshot đúng ngôn ngữ khi user nộp bài.

## Target Schema

`Question` vẫn giữ `_id` MongoDB làm khóa quan hệ nội bộ, nhưng thêm các field mới:

```ts
correctAnswerId: string;
translations: {
  vi?: QuestionTranslation;
  en?: QuestionTranslation;
  ja?: QuestionTranslation;
  ko?: QuestionTranslation;
  zh?: QuestionTranslation;
};
```

`QuestionTranslation`:

```ts
{
  content: string;
  answers: Array<{
    id: string;
    text: string;
    audioKey?: string;
  }>;
  explanation?: string;
  audioKey?: string;
  annotations: QuestionAnnotation[];
}
```

Legacy request payload vẫn có thể gửi `content`, `options`, `explanation`, `audioKey` trong giai đoạn chuyển tiếp, nhưng backend chỉ dùng chúng để build `translations.vi`.

## Current Implementation

Đã triển khai bước nền:

- `question.schema.ts`
  - Thêm `QuestionLanguage`.
  - Thêm `correctAnswerId`, `translations`.
  - Thêm schema `QuestionTranslation` và `QuestionTranslationAnswer`.
  - Thêm text search cho `translations.vi`.

- `create-question.request.dto.ts`
  - Cho phép request gửi `correctAnswerId`, `translations`.

- `question-payload-normalizer.service.ts`
  - Payload cũ tự sinh `translations.vi`.
  - Suy ra `correctAnswerId` từ option legacy có `isCorrect`.
  - Normalize `translations`, audio keys.
  - `collectAudioKeys()` quét cả audio trong translations.

- `get-questions-query.request.dto.ts`
  - Thêm query `lang`.

- `question.controller.ts`
  - `GET /v1/questions?lang=en`
  - `GET /v1/questions/:id?lang=en`
  - `GET /v1/questions/practice/topic/:topicNumber?lang=en`

- `question.service.ts`
  - Render response theo `translations[lang]`.
  - Fallback về `translations.vi`.
  - Dữ liệu mới không fallback về legacy root fields vì các field này không còn được persist.
  - Response có thêm `language`, `requestedLanguage`, `availableLanguages`.

## Next Steps

1. Backfill dữ liệu cũ

Tạo script migration để cập nhật toàn bộ documents trong `questions`:

- Nếu thiếu `correctAnswerId`, suy ra từ option legacy có `isCorrect`.
- Nếu thiếu `translations.vi`, tạo từ:
  - root `content -> translations.vi.content`
  - root `options[].key/text/audioKey -> translations.vi.answers[].id/text/audioKey`
  - root `explanation -> translations.vi.explanation`
  - root `audioKey -> translations.vi.audioKey`
  - Sau khi backfill xong, unset root `content`, `options`, `explanation`, `audioKey`.
  - `annotations -> translations.vi.annotations`

2. Hoàn thiện admin CRUD bản dịch

Admin API cần hỗ trợ rõ các use case:

- Tạo/sửa câu hỏi bằng payload legacy trong giai đoạn chuyển tiếp, nhưng chỉ persist vào `translations`.
- Tạo/sửa từng bản dịch trong `translations`.
- Validate mỗi bản dịch đều chứa answer có ID khớp `correctAnswerId`.
- Không cho bản dịch thiếu answer bắt buộc nếu ngôn ngữ đó được publish.

3. Chuẩn hóa response public

Public response nên dùng shape ổn định:

```json
{
  "id": "...",
  "language": "en",
  "requestedLanguage": "en",
  "availableLanguages": ["vi", "en"],
  "content": "What is real estate brokerage?",
  "options": [{ "key": "A", "text": "Acting as an intermediary..." }],
  "explanation": "...",
  "correctAnswerId": "A"
}
```

4. Kết nối với `exams`

Sau khi `question` ổn định, module `exams` cần:

- Khi render đề, truyền `lang` xuống `QuestionService`.
- Khi submit, lưu snapshot theo đúng `lang` user đã làm.
- Snapshot phải lưu `language`, `content`, `answers`, `explanation`, `audioKey`, `correctAnswerId`.

5. Kết nối với `wrong-questions`

`wrong-questions` không nên tự render lại từ question hiện tại nếu user đang ôn lịch sử cũ.

Cần lưu:

```ts
lastLanguage;
lastAttemptId;
lastSnapshot;
```

## Migration Acceptance Criteria

- Câu hỏi cũ vẫn trả response như trước nếu không truyền `lang`.
- `GET /v1/questions/:id?lang=vi` trả nội dung từ `translations.vi`.
- `GET /v1/questions/:id?lang=en` trả `translations.en` nếu có, nếu không fallback `vi`.
- Mọi câu hỏi active đều có `correctAnswerId` hợp lệ trong mỗi bản dịch.
- Mọi câu hỏi active đều có `translations.vi`.
- Build pass sau migration.
- Không mất audio key hiện có.
- Không đổi `_id` hiện có.

## Test Plan

Unit tests:

- `QuestionPayloadNormalizerService`
  - Legacy payload tạo đúng `translations.vi`.
  - Payload có `translations.en` được normalize đúng.
  - `correctAnswerId` được suy ra từ `isCorrect` của option legacy.
  - Reject bản dịch không chứa answer khớp `correctAnswerId`.

- `QuestionService`
  - Render đúng `lang=en`.
  - Fallback `en -> vi`.
  - Không phụ thuộc legacy root fields sau migration.
  - Presigned URL hoạt động với audio key trong translation.

Integration tests:

- Create question bằng legacy payload, kiểm tra MongoDB chỉ persist `translations.vi`.
- Update question thêm `translations.en`, sau đó GET với `lang=en`.
- Practice random topic nhận `lang` và trả content đúng ngôn ngữ.

Manual QA:

- Kiểm tra Swagger cho DTO mới.
- Kiểm tra admin import/export vẫn nhận legacy file format nhưng lưu schema mới.
- Kiểm tra response cũ của frontend vẫn đọc được `content`, `options`, `explanation`.

## Notes

- Không persist root `content`, `options`, `explanation`, `audioKey` trong collection `questions`.
- Không dùng text đáp án để chấm điểm; dùng `correctAnswerId`.
- Không lưu presigned URL trong MongoDB; chỉ lưu `audioKey`.
- Không snapshot lịch sử trong module `question`; snapshot sẽ thuộc `exams` hoặc `exam_attempts`.
