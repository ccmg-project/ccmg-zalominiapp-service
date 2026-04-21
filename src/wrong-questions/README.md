# Wrong Questions Module (Mistake Bank)

Module này quản lý "Ngân hàng câu hỏi sai" (Mistake Bank), giúp người dùng xem lại và luyện tập các câu hỏi họ đã làm sai trong các bài thi trước đó.

---

## Module làm gì

- Tự động lưu các câu hỏi trả lời sai sau khi nộp bài thi (`ExamService`).
- Cung cấp danh sách các câu hỏi đang bị sai (trạng thái `PENDING`).
- Cho phép người dùng làm lại (Retry) các câu hỏi này.
- Nếu trả lời đúng khi làm lại, câu hỏi sẽ được xóa khỏi ngân hàng câu hỏi sai (hoặc đánh dấu là hoàn thành).
- Theo dõi số lần làm lại của từng câu hỏi.
- Thống kê số lượng câu hỏi sai và đã giải quyết.

---

## Cấu trúc thư mục

```
wrong-questions/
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
Lấy danh sách các câu hỏi đang bị sai của người dùng hiện tại.

**Response `200`**
```json
{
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
            "createdAt": "2024-04-22T..."
        }
    ],
    "message": "Lấy danh sách câu hỏi sai thành công"
}
```

---

### GET `/statistics` 🔒
Lấy thống kê về Mistake Bank của người dùng.

**Response `200`**
```json
{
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

- `id`: Là ID của bản ghi `WrongQuestion` (không phải ID của Question gốc).

**Request body**
```json
{
  "chosenOption": "A"
}
```

**Response `200` (Nếu đúng)**
```json
{
    "success": true,
    "data": {
        "success": true,
        "message": "Chúc mừng! Bạn đã trả lời đúng và câu hỏi đã được xóa khỏi danh sách sai."
    },
    "message": "Giải quyết câu hỏi sai thành công"
}
```

**Response `200` (Nếu sai)**
```json
{
    "success": true,
    "data": {
        "success": false,
        "message": "Rất tiếc, bạn vẫn chọn chưa đúng. Hãy thử lại nhé!"
    },
    "message": "Câu trả lời chưa chính xác"
}
```

---

### POST `/sync` 🔒
Đồng bộ câu hỏi sai từ lịch sử thi cũ (`ExamHistory`). Hữu ích khi hệ thống mới được triển khai và cần nạp dữ liệu từ các bài thi trước đó.

**Response `200`**
```json
{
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
Mỗi `(userId, questionId)` là duy nhất trong Mistake Bank. Nếu người dùng làm sai cùng một câu hỏi ở nhiều bài thi khác nhau, hệ thống sẽ chỉ cập nhật `originalExamId` lần cuối cùng chứ không tạo bản ghi mới.

### Tự động hóa
Trong `ExamService.submitExam`, sau khi đánh giá bài làm, hệ thống sẽ tự động gọi `wrongQuestionsService.addWrongQuestions()` để đẩy các câu sai vào bank.

### Hoàn thành câu hỏi
Hiện tại, khi người dùng trả lời đúng ở chế độ Retry, hệ thống sẽ **xóa (Delete)** bản ghi khỏi bank để người dùng tập trung vào các câu còn lại. (Có thể thay đổi thành chuyển sang trạng thái `SOLVED` nếu cần lưu dấu vết).
