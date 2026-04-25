# Exam Module

Xử lý toàn bộ logic liên quan đến đề thi, nộp bài, lưu lịch sử bài làm và thống kê kết quả thi.

---

## Module làm gì

- **Quản lý đề thi**: Cung cấp danh sách đề thi theo phân loại (Cơ sở, Chuyên môn) và chi tiết từng đề.
- **Nộp bài & Tính điểm**: Xử lý logic nộp bài, tính điểm tự động phía Server để đảm bảo tính chính xác và bảo mật.
- **Lưu trữ Snapshot**: Toàn bộ nội dung câu hỏi được "chụp ảnh" lại và lưu trực tiếp vào bản ghi lịch sử, đảm bảo dữ liệu lịch sử không đổi ngay cả khi câu hỏi gốc bị sửa/xóa.
- **Lịch sử bài làm**: Cho phép người dùng xem lại danh sách các bài thi đã thực hiện và chi tiết từng câu trả lời kèm giải thích.
- **Thống kê kết quả**: Cung cấp các chỉ số như tổng số bài đã làm, điểm trung bình và tỉ lệ đạt.

---

## Cấu trúc thư mục

```
exams/
├── dto/                        # Data Transfer Objects cho Request/Response
│   ├── create-exam.dto.ts
│   ├── update-exam.dto.ts
│   ├── submit-exam.dto.ts
│   ├── get-exam-history.dto.ts
│   └── exam-statistics-response.dto.ts
├── repositories/               # Lớp truy vấn dữ liệu (Abstracting Mongoose)
│   └── exam.repository.ts
├── schemas/                    # Mongoose Schemas (MongoDB models)
│   ├── exam.schema.ts
│   └── exam-history.schema.ts
├── services/                   # Lớp xử lý Business Logic chính
│   └── exam.service.ts
├── exam.controller.ts          # Các API Endpoints
└── exams.module.ts             # Cấu hình Module
```

---

## API Endpoints

Base URL: `http://localhost:8001/v1`

### GET `/exams`
Lấy danh sách đề thi. Có thể lọc theo category.

**Query Parameters**
- `category`: `CO_SO` | `CHUYEN_MON` (Optional)

---

### POST `/exams/:examId/submit` 🔒
Nộp bài thi và nhận kết quả ngay lập tức.

**Request body**
```json
{
  "startedAt": "2026-04-25T14:00:00Z",
  "timeTakenSeconds": 450,
  "userAnswers": [
    {
      "questionId": "6985d0b5cb4375c4c7e89713",
      "chosenOption": "A",
      "displayOrder": ["A", "B", "C", "D"]
    }
  ],
  "questionOrder": ["6985d0b5...", "69873680..."]
}
```

**Response `200`**
```json
{
  "success": true,
  "data": {
    "examId": "698993bf...",
    "examName": "Đề thi mẫu",
    "score": 80,
    "isPassed": true,
    "correctCount": 8,
    "totalQuestions": 10,
    "timeTakenSeconds": 450
  }
}
```

---

### GET `/users/me/exam-history` 🔒
Lấy danh sách lịch sử thi của người dùng hiện tại.

---

### GET `/exams/history/:id` 🔒
Xem chi tiết một bài thi đã làm, bao gồm snapshot câu hỏi, đáp án đã chọn và giải thích.

---

### GET `/exams/statistics` 🔒
Lấy thống kê tổng quát của người dùng (Tổng số bài, Điểm trung bình, Tỉ lệ đạt).

> 🔒 = yêu cầu `Authorization: Bearer <access_token>` trong header.

---

## Quy tắc / Logic đặc biệt

### Snapshotting (Lưu dạng Document)
Để đảm bảo tính bất biến của lịch sử, hệ thống không chỉ lưu Ref tới câu hỏi mà lưu toàn bộ nội dung câu hỏi (`questionSnapshot`) vào bảng lịch sử. Điều này cho phép:
- Xem lại bài làm ngay cả khi câu hỏi gốc bị xóa.
- Giải thích và đáp án luôn khớp với nội dung tại thời điểm thi.

### Server-side Scoring (Tính điểm phía Server)
Hệ thống KHÔNG tin tưởng điểm số gửi lên từ Client. Khi nộp bài:
1. Server truy vấn đáp án đúng từ DB.
2. So sánh với `userAnswers` gửi lên.
3. Tính toán lại `score`, `correctCount` và `isPassed`.

### Hiệu năng Repository
`ExamRepository` sử dụng snapshot có sẵn trong Document để trả về chi tiết bài làm, tránh việc phải `$lookup` (join) nhiều collection, giúp tốc độ truy vấn cực nhanh (O(1) query).

### Pass Rate
Mặc định bài thi được coi là Đạt (`isPassed: true`) nếu điểm số đạt từ **70/100** trở lên.
