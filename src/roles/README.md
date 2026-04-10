# Roles Module

Concise overview of the Roles feature handling role storage and permission resolution for the consumer backend.

## Module Structure

```
src/roles
├── roles.module.ts          # Module configuration
├── roles.controller.ts      # API endpoints (Read-only for Consumer BE)
├── services/
│   └── role.service.ts      # Business logic & Permission resolution
├── repositories/
│   └── role.repository.ts   # Database operations (Mongoose)
├── schemas/
│   └── role.schema.ts       # Mongoose Schema definition
└── README.md                # This file
```

## Data Model (Mongoose)

- `_id`: ObjectId
- `name`: String (Unique, e.g., "admin", "tutor")
- `description`: String
- `permissions`: String[] (Array of permission strings like "courses:read")
- `createdAt`: Date
- `updatedAt`: Date

## Capabilities

### 1. Permission Resolution (Core)
- Lấy danh sách toàn bộ quyền hạn từ nhiều Role của một User.
- Hỗ trợ `flatMap` để gom tất cả `permissions[]` từ các Role trong database.
- Cung cấp dữ liệu cho `PermissionsGuard` để kiểm tra quyền truy cập.

### 2. List Roles
- Liệt kê toàn bộ danh sách Role hiện có trong hệ thống.
- Sử dụng `RoleRepository` để truy vấn trực tiếp từ MongoDB.

### 3. Get Role by ID/Name
- Truy xuất thông tin chi tiết của một Role cụ thể.
- Hiển thị đầy đủ danh sách chuỗi permissions đi kèm.

## Endpoints (Summary)

> **Note**: Vì đây là Backend Consumer dành cho người dùng, các tác vụ thay đổi dữ liệu (POST, PATCH, DELETE) được quản lý tập trung tại Admin BE riêng biệt.

### 1. GET /v1/roles — List roles
Access: `Authenticated User` — Permission: `roles:read`

Response:
```json
{
  "success": true,
  "statusCode": 200,
  "data": [
    {
      "_id": "65f1a2b3...",
      "name": "admin",
      "description": "System administrator",
      "permissions": ["courses:create", "courses:read", "roles:read"],
      "createdAt": "2024-01-01...",
      "updatedAt": "2024-01-02..."
    }
  ]
}
```

### 2. GET /v1/roles/:id — Get by ID
Access: `Authenticated User` — Permission: `roles:read`

Response:
```json
{
  "success": true,
  "statusCode": 200,
  "data": {
    "name": "tutor",
    "permissions": ["exams:read", "exams:update"]
  }
}
```

## Security & RBAC

### Authentication
- Tất cả endpoints yêu cầu JWT token hợp lệ trong Header: `Authorization: Bearer <token>`

### Permissions Structure
Hệ thống sử dụng định dạng chuỗi `resource:action`. Danh sách quyền mặc định:
- `roles:read` - Xem danh sách vai trò
- `courses:read/create/update/delete` - Quản lý khóa học
- `exams:read/create/update/delete` - Quản lý bài thi

### PermissionsGuard Logic
1. Extract `roles[]` (mảng string) từ JWT Payload của User.
2. `RoleService` truy vấn các Role tương ứng trong MongoDB.
3. Gộp toàn bộ mảng `permissions` từ các Role đó.
4. Đối chiếu với yêu cầu của decorator `@RequirePermissions()`.

## Business Logic Notes

- **Read-Only Context**: Module này trong User BE không thực hiện ghi dữ liệu. Mọi thay đổi về Role/Permission thực hiện tại Admin BE sẽ phản ánh ngay lập tức tại đây nhờ cơ chế truy vấn DB trực tiếp.
- **Global Availability**: `RolesModule` được đăng ký là `@Global()`, cho phép các module khác (như `AuthModule`) truy cập `RoleService` mà không cần import lại.

## Performance considerations

### Indexing
- Đã đánh index `unique` trên trường `name` trong `RoleSchema` để tối ưu tốc độ tìm kiếm vai trò.

### Query optimization
- `RoleService` sử dụng phương thức `findByNames` để lấy nhiều Role trong 1 câu truy vấn duy nhất dùng toán tử `$in`, giảm thiểu số lượng request tới database.
