# Auth Module

Xử lý toàn bộ việc xác thực và quản lý phiên đăng nhập cho hai client:

- **Flutter app** — đăng ký/đăng nhập bằng email + password
- **Zalo Mini App** — đăng nhập bằng Zalo access token

---

## Module làm gì

- Xác thực người dùng qua email/password hoặc Zalo token
- Cấp JWT access token (1 giờ) + refresh token (30 ngày) sau khi xác thực thành công
- Quản lý vòng đời token: refresh (rotation), logout (blacklist)
- Bảo vệ các endpoint yêu cầu đăng nhập qua `JwtAuthGuard`
- Cho phép xem và cập nhật thông tin cá nhân

---

## Cấu trúc thư mục

```
auth/
├── dto/
│   └── request
│        ├── login.request.dto.ts
│        ├── refresh-token.request.dto.ts
│        ├── register.request.dto.ts
│        └── update-profile.request.dto.ts
│        └── zalo-login.request.dto.ts
│   └── response
├── guards/
│   └── jwt-auth.guard.ts
├── interfaces/
│   └── auth.interface.ts        # UserDto, TokenPair, AuthResponse
├── services/
│   └── zalo.service.ts          # Gọi Zalo Graph API
├── auth.controller.ts
├── auth.module.ts
└── auth.service.ts
```

---

## API Endpoints

Base URL: `http://localhost:8001/v1`

### POST `/auth/register`

Đăng ký tài khoản mới bằng email. Trả về thông tin user và cặp token.

**Request body**
```json
{
  "email": "test@ccmg.vn",
  "password": "123456",
  "name": "Nguyễn Văn A",
  "phoneNumber": "0901234567",
  "gender": "male",
  "bod": "2000-01-15"
}
```

> `phoneNumber`, `gender`, `bod` là optional. `gender` chỉ chấp nhận: `male` | `female` | `other`.

**Response `201`**
```json
{
    "statusCode": 200,
    "success": true,
    "data": {
        "user": {
            "uid": "69c5ebefcf7a1f733ed0448a",
            "email": "chun@ccmg.vn",
            "name": "Nguyễn Văn A",
            "phoneNumber": "0901234567",
            "gender": "male",
            "bod": "2000-01-15T00:00:00.000Z",
            "provider": "email",
            "createdAt": "2026-03-27T02:31:11.123Z"
        },
        "tokens": {
            "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
            "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
            "expiresIn": 3600
        }
    },
    "message": "Đăng nhập thành công",
    "timestamp": "2026-03-27T03:56:52.399Z",
    "path": "/v1/auth/login"
}
```

**Lỗi có thể xảy ra**

| Status | errorCode | Mô tả |
|--------|-----------|-------|
| 409 | `EMAIL_IN_USE` | Email đã được đăng ký |
| 400 | `BAD_REQUEST` | Dữ liệu không hợp lệ (email sai định dạng, password < 6 ký tự...) |

---

### POST `/auth/login`

Đăng nhập bằng email + password.

**Request body**
```json
{
  "email": "test@ccmg.vn",
  "password": "123456"
}
```

**Response `200`** — format giống `/auth/register`.

**Lỗi có thể xảy ra**

| Status | errorCode | Mô tả |
|--------|-----------|-------|
| 401 | `WRONG_PASSWORD` | Sai mật khẩu hoặc email không tồn tại |

---

### POST `/auth/zalo-login`

Đăng nhập hoặc đăng ký tự động qua Zalo. Nếu `userInfo` không được gửi, server sẽ tự gọi Zalo API để lấy.

**Request body**
```json
{
  "accessToken": "<zalo_access_token>",
  "phoneToken": "<zalo_phone_token>",
  "userInfo": {
    "zaloId": "1234567890",
    "name": "Trần Thị B",
    "avatar": "https://example.com/avatar.jpg"
  }
}
```

> `phoneToken` và `userInfo` là optional.

**Response `200`** — format giống trên, `provider` sẽ là `"zalo"`.

---

### POST `/auth/refresh-token`

Đổi refresh token lấy cặp token mới. Token cũ bị thu hồi ngay sau khi dùng (rotation).

**Request body**
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIs..."
}
```

**Response `200`**
```json
{
  "success": true,
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIs...",
    "expiresIn": 3600
  }
}
```

---

### POST `/auth/logout` 🔒

Thu hồi refresh token. Yêu cầu `Authorization: Bearer <access_token>`.

**Request body**
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIs..."
}
```

**Response `200`**
```json
{
  "success": true,
  "message": "Đăng xuất thành công"
}
```

---

### GET `/auth/me` 🔒

Lấy thông tin user hiện tại từ token.

**Response `200`**
```json
{
  "success": true,
  "data": {
    "uid": "665f1a2b3c4d5e6f7a8b9c0d",
    "email": "test@ccmg.vn",
    "name": "Nguyễn Văn A",
    "provider": "email"
  }
}
```

---

### PATCH `/users/me` 🔒

Cập nhật thông tin cá nhân. Chỉ gửi các field cần thay đổi.

**Request body**
```json
{
  "name": "Tên mới",
  "gender": "female",
  "bod": "1995-06-20",
  "phoneNumber": "0909999888"
}
```

**Response `200`** — trả về user đã cập nhật, format giống `GET /auth/me`.

> 🔒 = yêu cầu `Authorization: Bearer <access_token>` trong header.

---

## Quy tắc / Logic đặc biệt

### Refresh token rotation
Mỗi lần gọi `/auth/refresh-token`, token cũ bị xóa khỏi DB và token mới được cấp. Nếu ai đó dùng lại token cũ, request sẽ bị từ chối với `401`.

### Refresh token lưu dạng hash
Refresh token được `bcrypt.hash` trước khi lưu vào `user.refreshTokens[]`. DB bị lộ cũng không dùng được token gốc.

### Zalo upsert
Nếu `zaloId` đã tồn tại trong DB thì cập nhật thông tin (tên, avatar), không tạo user mới. Dùng `findOneAndUpdate` với `upsert: true`.

### Provider phân biệt Flutter vs Zalo
Field `provider: "email" | "zalo"` xác định user đến từ đâu. Email user không có `zaloId`, Zalo user không có `passwordHash`.

### `passwordHash` không bao giờ trả về client
`mapToUserDto()` chỉ map các field được phép. `passwordHash` không có trong `UserDto`.

### JWT Guard kiểm tra user tồn tại
Ngoài verify chữ ký JWT, guard còn query DB kiểm tra user có thực sự tồn tại không — tránh trường hợp token còn hạn nhưng user đã bị xóa.

---

## Environment Variables cần thiết

| Biến | Mô tả |
|------|-------|
| `JWT_SECRET` | Secret để ký access token |
| `JWT_REFRESH_SECRET` | Secret riêng để ký refresh token (khác `JWT_SECRET`) |
| `ZALO_APP_SECRET` | Dùng để lấy số điện thoại từ Zalo API |