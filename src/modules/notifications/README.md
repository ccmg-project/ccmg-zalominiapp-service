# Notifications Module

Module này quản lý hệ thống thông báo cá nhân và hệ thống, hỗ trợ lưu trữ vào database và đẩy thông báo thời gian thực (realtime) qua WebSocket (Socket.io).

---

## Module làm gì

- **Realtime push**: Gửi thông báo trực tiếp qua socket đến client đang kết nối (Targeted hoặc Broadcast).
- **Database persistence**: Lưu trữ lịch sử thông báo để người dùng xem lại.
- **Quản lý trạng thái đã đọc**: Đánh dấu đã đọc cho từng thông báo hoặc toàn bộ.
- **Phân quyền**: API quản trị được bảo vệ bởi RBAC (`@Permissions`), API người dùng được bảo vệ bởi JWT.

---

## Cấu trúc thư mục

```
modules/notifications/
├── dto/
│   └── request/
│       ├── create-notification.request.dto.ts
│       └── query-notification.request.dto.ts
├── repositories/
│   └── notification.repository.ts
├── schemas/
│   └── notification.schema.ts
├── services/
│   └── notification.service.ts
├── notification.controller.ts
├── notification.gateway.ts
├── notification.module.ts
└── README.md
```

---

## API Endpoints

Base URL: `/v1/notifications`

### Giao diện Client (Yêu cầu `Authorization: Bearer <access_token>`)

#### GET `/me` 🔒
Lấy danh sách thông báo của người dùng hiện tại (gồm thông báo gửi riêng và thông báo broadcast có `recipientId: null`).

- **Query Params**:
  - `page`: Số trang (mặc định: 1)
  - `limit`: Số lượng (mặc định: 20, tối đa: 100)
  - `isRead`: Lọc theo trạng thái đã đọc (`true`, `false`)
  - `type`: Lọc theo loại (`SYSTEM`, `EXAM_REMINDER`, `ANNOUNCEMENT`)

**Response `200`**
```json
{
  "statusCode": 200,
  "success": true,
  "data": {
    "data": [
      {
        "_id": "6651...",
        "title": "Nhắc nhở ôn thi",
        "message": "Bạn có bài thi sắp diễn ra!",
        "type": "EXAM_REMINDER",
        "recipientId": "6651a1b2...",
        "isRead": false,
        "readAt": null,
        "metadata": { "examId": "6651..." },
        "createdAt": "2026-06-09T..."
      }
    ],
    "total": 5,
    "page": 1,
    "limit": 20
  },
  "message": "Lấy danh sách thông báo thành công"
}
```

---

#### GET `/me/unread-count` 🔒
Đếm số lượng thông báo chưa đọc của người dùng hiện tại.

**Response `200`**
```json
{
  "statusCode": 200,
  "success": true,
  "data": { "unreadCount": 3 },
  "message": "Đếm thông báo chưa đọc thành công"
}
```

---

#### PATCH `/read-all` 🔒
Đánh dấu tất cả thông báo của người dùng hiện tại là đã đọc.

---

#### PATCH `/:id/read` 🔒
Đánh dấu một thông báo cụ thể là đã đọc.

---

### Giao diện Admin (Yêu cầu Token & Permission)

#### POST `/` 🔒
Tạo thông báo mới và đẩy realtime qua WebSocket.

- **Permissions**: `create:notifications`
- **Request Body**:
```json
{
  "title": "Nhắc nhở nộp bài",
  "message": "Đã đến giờ nộp bài thi thử!",
  "type": "EXAM_REMINDER",
  "recipientId": "6651a1b2c3d4e5f6a7b8c9d0",
  "metadata": { "examId": "6651a1b2c3d4e5f6a7b8c9d1" }
}
```

> Bỏ trống `recipientId` để broadcast cho tất cả user đang kết nối.

---

#### GET `/` 🔒
Lấy toàn bộ thông báo trong hệ thống (có phân trang).

- **Permissions**: `read:notifications`
- **Query Params**: `page`, `limit`, `isRead`, `type`

---

## WebSocket

### Kết nối

Client kết nối tới server qua Socket.io và gửi token JWT:

```js
const socket = io('ws://localhost:8001', {
  auth: { token: '<access_token>' }
});
```

### Event nhận thông báo

```js
socket.on('onNotification', (data) => {
  console.log('Thông báo mới:', data);
});
```

### Luồng xử lý

1. Admin gọi `POST /v1/notifications` → Service lưu vào DB.
2. Service kiểm tra `recipientId`:
   - **Có `recipientId`**: Gateway emit `onNotification` tới socket của user đó.
   - **Không có `recipientId`** (broadcast): Gateway emit `onNotification` cho toàn bộ client.

---

## Logics Đặc biệt

### Broadcast vs Targeted
- Thông báo có `recipientId = null` là broadcast. Khi user gọi `GET /me`, hệ thống trả về cả broadcast và thông báo riêng bằng query `$or: [{ recipientId: userId }, { recipientId: null }]`.

### Bảo mật WebSocket
Gateway yêu cầu token JWT qua `client.handshake.auth.token` hoặc header `Authorization`. Chỉ khi token hợp lệ, socket ID mới được map với user ID để nhận thông báo targeted.

### Notification Types
| Type | Mô tả |
|------|--------|
| `SYSTEM` | Thông báo hệ thống (bảo trì, cập nhật) |
| `EXAM_REMINDER` | Nhắc nhở thi |
| `ANNOUNCEMENT` | Thông báo liên quan đến Announcement |
