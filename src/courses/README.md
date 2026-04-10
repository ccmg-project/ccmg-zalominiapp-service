# Courses Module

Quản lý toàn bộ thông tin về các khóa học và định tuyến kết nối với các bài thi (Exams), câu hỏi (Questions) bên trong hệ thống CCMG Zalo Mini App.

## Module Structure

```
src/courses
├── dto/
│   ├── create-course.request.dto.ts
│   ├── query-course.request.dto.ts
│   └── update-course.request.dto.ts
├── repositories/
│   └── course.repository.ts         # Giao tiếp MongoDB, xử lý custom query
├── schemas/
│   └── course.schema.ts             # Định nghĩa model Course
├── services/
│   ├── course.service.spec.ts       # Unit tests cho service
│   └── course.service.ts            # Xử lý business logic & Exception handling
├── courses.controller.spec.ts       # Unit tests cho controller
├── courses.controller.ts            # API endpoints & Guards
├── courses.module.ts                # Module configuration
└── README.md                        # This file
```

## Data Model (Mongoose)

- `_id`: ObjectId
- `name`: String (Required)
- `description`: String
- `thumbnail`: String (URL)
- `createdAt`: Date
- `updatedAt`: Date

## Capabilities

### 1. Course Management
- Cung cấp đầy đủ các thao tác CRUD (Tạo, Đọc, Cập nhật, Xóa).
- Hỗ trợ cập nhật từng phần (Partial Update) thông qua phương thức `PATCH`.
- Tự động kiểm tra sự tồn tại của khóa học trước khi thực hiện hành động.

### 2. Advanced Querying
- **Filter theo IDs**: Hỗ trợ lấy danh sách khóa học theo mảng IDs.
- **Filter theo Exams**: Lọc ra các khóa học đã được cấu hình bài thi (`hasExams=true`).
- **Sorting**: Sắp xếp linh hoạt theo thời gian tạo (`asc`/`desc`).

### 3. Resource Linking
- Truy xuất danh sách bài thi (`Exams`) trực thuộc khóa học.
- Truy xuất ngân hàng câu hỏi (`Questions`) của khóa học.
- Kiểm tra nhanh trạng thái có bài thi của khóa học (`exists` endpoint).

## Endpoints (Summary)

Base URL: `http://localhost:8001/v1/courses`

### 1. GET / — List courses
Access: `Authenticated User` — Permission: `courses:read`

**Query Parameters (Optional)**: `ids`, `sortByCreatedAt`, `hasExams`.

**Response `200`**:
```json
{
  "success": true,
  "statusCode": 200,
  "data": [
    {
      "_id": "65b93d1234567890abcdef12",
      "name": "Khóa học React Nâng cao",
      "description": "Nắm vững các hook và pattern trong React",
      "thumbnail": "https://example.com/react.png",
      "createdAt": "2026-03-27T10:00:00.000Z",
      "updatedAt": "2026-03-27T10:00:00.000Z"
    }
  ],
  "message": "Lấy danh sách khóa học thành công"
}
```

### 2. POST / — Create course
Access: `Admin/Manager` — Permission: `courses:create`

**Request Body**:
```json
{
  "name": "Khóa học Flutter",
  "description": "Lập trình ứng dụng đa nền tảng",
  "thumbnail": "https://example.com/flutter.png"
}
```

**Response `201`**:
```json
{
  "success": true,
  "statusCode": 201,
  "data": {
    "_id": "65b93d1234567890abcdef13",
    "name": "Khóa học Flutter",
    "description": "Lập trình ứng dụng đa nền tảng",
    "thumbnail": "https://example.com/flutter.png",
    "createdAt": "2026-04-04T07:15:23.000Z"
  }
}
```

### 3. GET /:id — Get detail
Access: `Authenticated User` — Permission: `courses:read`

**Response `200`**: Trả về chi tiết Object khóa học tương tự danh sách (nhưng là 1 object).

### 4. PATCH /:id — Update course
Access: `Admin/Manager` — Permission: `courses:update`

**Request Body**: (Các trường gửi lên là tùy chọn)
```json
{
  "name": "Tên khóa học mới",
  "thumbnail": "https://updated-link.com"
}
```

**Response `200`**: Trả về Object đã cập nhật.

### 5. DELETE /:id — Delete course
Access: `Admin` — Permission: `courses:delete`

**Response `200`**:
```json
{
  "success": true,
  "statusCode": 200,
  "message": "Xóa khóa học thành công"
}
```

### 6. GET /:id/exams — List exams in course
Access: `Authenticated User` — Permission: `courses:read`

**Response `200`**:
```json
{
  "success": true,
  "data": [
    {
      "_id": "65f1a2...",
      "name": "Kiểm tra cơ bản",
      "category": "CO_SO",
      "time": 60
    }
  ]
}
```

### 7. GET /:id/questions — List questions in course
Access: `Authenticated User` — Permission: `courses:read`

## Security & RBAC

### Authentication
- Tất cả endpoints yêu cầu JWT token hợp lệ: `Authorization: Bearer <token>`

### Permissions
Hệ thống sử dụng `PermissionsGuard` để kiểm tra quyền hạn trước khi vào Controller:
- `courses:read`: Xem danh sách và chi tiết khóa học + tài nguyên liên quan.
- `courses:create`: Quyền tạo khóa học mới.
- `courses:update`: Quyền chỉnh sửa thông tin.
- `courses:delete`: Quyền xóa khóa học (quyền cao cấp).

## Business Logic Notes

- **No Pagination**: Để tối ưu Mini App, danh sách trả về toàn bộ kết quả phù hợp mà không chia trang.
- **Relational Pipeline**: Khóa học không lưu mảng `exams` trực tiếp. Liên kết được thực hiện thông qua `courseId` ở schema Exam/Question để tránh phình dữ liệu.
- **Cache Mechanism**: Sử dụng `CacheInterceptor` cho tất cả các yêu cầu `GET` để giảm tải DB và tăng tốc độ phản hồi.

## Performance considerations

### Indexing
- Đã đánh index trên trường `email` (trong User) và `_id` mặc định.
- Khuyến nghị đánh thêm index cho `courseId` trong collection Exams và Questions.

### Query optimization
- Sử dụng `.distinct()` và `$in` cho các logic kiểm tra quan hệ dữ liệu chéo giữa các collection.
