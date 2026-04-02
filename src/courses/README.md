# Courses Module

Quản lý toàn bộ thông tin về các khóa học và định tuyến kết nối với các bài thi (Exams), câu hỏi (Questions) bên trong hệ thống CCMG Zalo Mini App.

---

## Module làm gì

- Cung cấp các thao tác CRUD cơ bản cho Khóa học (Tạo, Đọc, Cập nhật, Xóa).
- Hỗ trợ các truy vấn nâng cao (Batch query) để lấy nhiều khóa học cùng lúc thông qua danh sách IDs hoặc lọc theo trạng thái.
- Quản lý mối quan hệ dữ liệu liên kết: Lọc các khóa học có bài thi, kiểm tra tồn tại bài thi, và truy xuất danh sách bài thi/câu hỏi trực thuộc.
- Hỗ trợ sắp xếp linh hoạt theo thời gian tạo (`createdAt`).
- Tối ưu hóa hiệu năng đọc dữ liệu thông qua `CacheInterceptor`.
- Cung cấp API Documentation đầy đủ và tự động qua chuẩn Swagger.

---

## Cấu trúc thư mục

```
courses/
├── dto/
│   ├── create-course.request.dto.ts
│   ├── query-course.request.dto.ts
│   └── update-course.request.dto.ts
├── repositories/
│   └── course.repository.ts         # Giao tiếp MongoDB, xử lý custom query phức tạp
├── schemas/
│   └── course.schema.ts             # Định nghĩa model Course
├── services/
│   ├── course.service.spec.ts       # Unit tests cho service
│   └── course.service.ts            # Xử lý business logic, quăng Error Exceptions
├── courses.controller.spec.ts       # Unit tests cho controller
├── courses.controller.ts            # Định tuyến API
├── courses.module.ts                # Khai báo module và inject models
└── README.md
```

---

## API Endpoints

Base URL: `http://localhost:8001/v1`

### POST `/courses`

Tạo khóa học mới.

**Request body**
```json
{
  "name": "Khóa học React Nâng cao",
  "description": "Nắm vững các hook và pattern trong React",
  "thumbnail": "https://example.com/react.png"
}
```

**Response `201`**
```json
{
  "_id": "65b93d1234567890abcdef12",
  "name": "Khóa học React Nâng cao",
  "description": "Nắm vững các hook và pattern trong React",
  "thumbnail": "https://example.com/react.png",
  "createdAt": "2026-03-27T10:00:00.000Z",
  "updatedAt": "2026-03-27T10:00:00.000Z",
  "__v": 0
}
```

**Lỗi có thể xảy ra**

| Status | Mô tả |
|--------|-------|
| 400 | `BadRequestException`: Dữ liệu không hợp lệ (thiếu `name`, sai định dạng URL `thumbnail`...) |

---

### GET `/courses`

Lấy danh sách tất cả các khóa học. Hỗ trợ query params để filter.

**Query Parameters (Optional)**
- `ids`: Chuỗi các ID cách nhau bằng dấu phẩy (vd: `123,456`)
- `sortByCreatedAt`: `asc` | `desc`
- `hasExams`: `true` (Lọc ra các khóa học có ít nhất 1 bài thi)

**Response `200`**
```json
[
  {
    "_id": "65b93d...",
    "name": "Khóa học React",
    "description": "...",
    "thumbnail": "..."
  }
]
```

---

### GET `/courses/:id`

Lấy thông tin chi tiết của một khóa học cụ thể.

**Response `200`** — Format tương tự object khóa học trả về tại lúc POST.

**Lỗi có thể xảy ra**

| Status | Mô tả |
|--------|-------|
| 404 | `NotFoundException`: Không tìm thấy khóa học tương ứng ID |

---

### PUT `/courses/:id`

Cập nhật thông tin khóa học. Chỉ gửi các field cần thay đổi.

**Request body**
```json
{
  "name": "Tên khóa học đã được sửa"
}
```

**Response `200`** — Trả về object khóa học sau khi cập nhật thành công.

**Lỗi có thể xảy ra**

| Status | Mô tả |
|--------|-------|
| 404 | `NotFoundException`: Không tìm thấy khóa học để update |

---

### DELETE `/courses/:id`

Xóa một khóa học khỏi hệ thống.

**Response `200`**
```json
{
  "message": "Course deleted successfully"
}
```

**Lỗi có thể xảy ra**

| Status | Mô tả |
|--------|-------|
| 404 | `NotFoundException`: Không tìm thấy khóa học để xóa |

---

### GET `/courses/:id/exams/exists` 

Kiểm tra nhanh xem khóa học có chứa bài kiểm tra nào không.

**Response `200`**
Trả về Boolean: `true` hoặc `false`

---

### GET `/courses/:id/exams` 

Lấy toàn bộ danh sách bài thi (Exams) trực thuộc khóa học này.

**Response `200`**
```json
[
  {
    "_id": "...",
    "name": "Bài thi giữa kỳ",
    "category": "CO_SO",
    "time": 60,
    "courseId": "..."
  }
]
```

---

### GET `/courses/:id/exams/:examId` 

Lấy chi tiết một bài thi cụ thể trong khóa học. Thông tin trả về sẽ được dùng `populate` để join sâu kèm theo danh sách chi tiết các Câu hỏi (Questions).

**Response `200`**
Trả về chi tiết object bài thi. Danh sách câu hỏi nằm ở field `questions`.

**Lỗi có thể xảy ra**

| Status | Mô tả |
|--------|-------|
| 404 | `NotFoundException`: Exam not found for this course |

---

### GET `/courses/:id/questions` 

Lấy toàn bộ các câu hỏi (Questions) nằm trong khóa học (rất hữu dụng khi cần build các trang quản lý ngân hàng câu hỏi tổng).

**Response `200`**
```json
[
  {
    "_id": "...",
    "content": "React là gì?",
    "options": [...],
    "courseId": "..."
  }
]
```

---

## Quy tắc / Logic đặc biệt

### Không phân trang (No Pagination)
Để đảm bảo trải nghiệm người dùng mượt mà và load nhanh dữ liệu trong môi trường Mini App, danh sách khóa học hiện tại trả về toàn bộ kết quả phù hợp mà không chia trang (pagination). Các tham số `page` và `limit` đã được gỡ bỏ để đơn giản hóa giao tiếp API.

### Mongoose Relational Pipeline
Khóa học **không lưu** mảng trực tiếp các `exams` bên trong Schema của `Course` để tránh bị phình to Document (unbounded arrays). Thay vào đó, nó thiết lập ObjectId reference `courseId` gắn ở từng `Exam` & `Question` schema. 
Logic filter query `hasExams=true` được xử lý hiệu năng cao bằng hàm `examModel.distinct('courseId')` kết hợp với toán tử `$in` nhằm ánh xạ danh sách ngược lại bên trong repo của course, tối ưu hóa quá trình duyệt.

### Cache mechanism
Các lệnh `GET` đều được bọc bởi `@UseInterceptors(CacheInterceptor)` để giảm tải việc truy vấn liên lặp tục vào MongoDB, đặc biệt có lợi với các endpoints load danh sách hiển thị cho nhiều client. Mặc định NestJS sẽ dùng in-memory cache nếu chưa config redis provider.

### Swagger DTO Inheritance
File update DTO `UpdateCourseRequestDto` sử dụng `PartialType` trực tiếp được import từ namespace `@nestjs/swagger`. Thao tác này giúp các descriptions, attributes của Swagger từ form `CreateCourseRequestDto` gốc được tự động kế thừa hoàn toàn sang API của chức năng Update mà không cần tốn công khai báo lại.

### Schema Validation & Exception Filter
Service luôn check chéo data đầu vào và quăng các core exceptions chuẩn NestJS (`BadRequestException`, `NotFoundException`) sớm nhất ở layer service trước khi chúng có thể tiếp cận repository layer, giúp response báo lỗi đến frontend luôn tường minh và dễ debug.

---

## Environment Variables cần thiết

| Biến | Mô tả |
|------|-------|
| N/A | Module này chạy độc lập dựa vào Config Database toàn App, không yêu cầu ENV nội bộ đặc thù nào. |
