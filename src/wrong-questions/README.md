# Wrong Questions Module (Mistake Bank)

Module này quản lý "Ngân hàng câu hỏi sai" (Mistake Bank), giúp người dùng xem lại và luyện tập các câu hỏi họ đã làm sai trong các bài thi trước đó.

---

## Module làm gì

- Tự động lưu các câu hỏi trả lời sai sau khi nộp bài thi (`ExamService`).
- Cung cấp danh sách các câu hỏi đang bị sai (trạng thái `PENDING`).
- Cho phép người dùng làm lại (Retry) các câu hỏi này.
- Nếu trả lời đúng khi làm lại, câu hỏi sẽ được đánh dấu là hoàn thành (`SOLVED`).
- Theo dõi số lần làm lại của từng câu hỏi.
- Thống kê số lượng câu hỏi sai và đã giải quyết.

---

## Cấu trúc thư mục

```
wrong-questions/
├── dto/
│   └── submit-answer.dto.ts
├── repositories/
│   └── wrong-question.repository.ts
├── schemas/
│   └── wrong-question.schema.ts
├── services/
│   └── wrong-questions/
│       └── wrong-questions.service.ts
├── wrong-questions.controller.ts
├── wrong-questions.module.ts
└── README.md
```

---

## API Endpoints

Base URL: `http://localhost:8001/v1/wrong-questions`

Tất cả các endpoint yêu cầu `Authorization: Bearer <access_token>`.

### GET `/` 🔒
Lấy danh sách các câu hỏi đang bị sai của người dùng hiện tại (có phân trang).

- **Permissions**: `read:wrong-questions`
- **Query Params**:
  - `page`: Số trang (mặc định: 1)
  - `limit`: Số bản ghi mỗi trang (mặc định: 20, tối đa: 100)

**Response `200`**
```json
{
    "statusCode": 200,
    "success": true,
    "data": [
        {
            "_id": "6626888...",
            "userId": "6626812...",
            "questionId": {
                "_id": "66267abc...",
                "content": "Câu hỏi mẫu là gì?",
                "options": [...]
            },
            "attempts": 2,
            "status": "PENDING",
            "createdAt": "2024-04-22T...",
            "originalExamId": "..."
        }
    ],
    "meta": {
        "total": 50,
        "page": 1,
        "limit": 20
    },
    "message": "Lấy danh sách câu hỏi sai thành công"
}
```

---

### GET `/statistics` 🔒
Lấy thống kê về Mistake Bank của người dùng.

- **Permissions**: `read:wrong-questions`

**Response `200`**
```json
{
    "statusCode": 200,
    "success": true,
    "data": {
        "total": 15,
        "pending": 10,
        "solved": 5
    },
    "message": "Lấy thống kê thành công"
}
```

---

### POST `/:id/submit` 🔒
Làm lại một câu hỏi sai.

- **Permissions**: `update:wrong-questions`
- **Params**: `id` là ID của bản ghi `WrongQuestion` (không phải ID của Question gốc).

**Request body**
```json
{
  "chosenOption": "A"
}
```

**Response `200` (Nếu đúng)**
```json
{
    "statusCode": 200,
    "success": true,
    "data": {
        "success": true,
        "message": "Chúc mừng! Bạn đã trả lời đúng và câu hỏi đã được xóa khỏi danh sách sai."
    },
    "message": "Giải quyết câu hỏi sai thành công"
}
```

---

### POST `/sync` 🔒
Đồng bộ câu hỏi sai từ lịch sử thi cũ (`ExamHistory`).

- **Permissions**: `update:wrong-questions` (Dành cho Admin/Hệ thống)

**Response `200`**
```json
{
    "statusCode": 200,
    "success": true,
    "data": {
        "success": true,
        "totalMigrated": 45,
        "totalHistoriesProcessed": 20
    },
    "message": "Đồng bộ dữ liệu thành công"
}
```

---

## Logics Đặc biệt

### Upsert Logic
Mỗi `(userId, questionId)` là duy nhất trong Mistake Bank. Nếu người dùng làm sai cùng một câu hỏi ở nhiều bài thi khác nhau, hệ thống sẽ chỉ cập nhật `originalExamId` lần cuối cùng chứ không tạo bản ghi mới. Điều này giúp tránh làm loãng danh sách câu hỏi sai.

### Tự động hóa
Trong `ExamService.submitExam`, sau khi đánh giá bài làm, hệ thống sẽ tự động gọi `wrongQuestionsService.addWrongQuestions()` để đẩy các câu sai vào bank.

### Trạng thái câu hỏi
- **PENDING**: Câu hỏi đang đợi người dùng giải quyết.
- **SOLVED**: Người dùng đã trả lời đúng ở chế độ Retry. Khi ở trạng thái này, câu hỏi sẽ không xuất hiện trong danh sách luyện tập thông thường nhưng vẫn lưu lại dấu vết để thống kê.
