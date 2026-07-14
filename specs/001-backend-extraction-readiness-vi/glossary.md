# Glossary - Thuật ngữ nên giữ tiếng Anh

Các thuật ngữ dưới đây nên giữ tiếng Anh trong tài liệu và code review để tránh dịch sai
nghĩa kỹ thuật.

| Thuật ngữ | Cách dùng khuyến nghị | Ghi chú |
|-----------|------------------------|---------|
| `backend` | Giữ nguyên | Tên submodule, không dịch thành "phần sau". |
| `frontend`, `mini-app`, `mobile-app` | Giữ nguyên | Tên client/submodule. |
| `module` | Giữ nguyên hoặc "module" | Tránh dịch thành "mô-đun" nếu code đang dùng `module`. |
| `modular monolith` | Giữ nguyên | Có thể chú thích: monolith chia theo module. |
| `service extraction` | Giữ nguyên | Ý là tách module thành service độc lập về sau. |
| `public-api.ts` | Giữ nguyên | Tên file contract public surface. |
| `public surface` | Giữ nguyên hoặc "bề mặt public" | API được module cho phép dùng từ ngoài. |
| `contract` | Giữ nguyên | Bao gồm REST, Socket.IO, internal contract. |
| `boundary gate` | Giữ nguyên | Gate kiểm tra ranh giới module. |
| `dependency-cruiser` | Giữ nguyên | Tên tool. |
| `ESLint` | Giữ nguyên | Tên tool. |
| `CI` | Giữ nguyên | Continuous Integration. |
| `repository layer` | Giữ nguyên | Lớp truy cập data. |
| `schema`, `model`, `collection` | Giữ nguyên | Thuật ngữ MongoDB/Mongoose. |
| `domain event` | Giữ nguyên | Event nghiệp vụ. |
| `transactional outbox` / `outbox` | Giữ nguyên | Pattern quan trọng, không nên dịch. |
| `processed_events` | Giữ nguyên | Tên collection. |
| `idempotency` / `Idempotency-Key` | Giữ nguyên | Dịch dài dễ sai; có thể chú thích là "chống xử lý lặp". |
| `correlationId` / `X-Request-ID` | Giữ nguyên | Tên field/header. |
| `EventRelay` | Giữ nguyên | Tên port/abstraction. |
| `handler registry` | Giữ nguyên | Registry map event type -> handlers. |
| `OpenAPI`, `Swagger`, `Socket.IO` | Giữ nguyên | Tên chuẩn/tool. |
| `snapshot test`, `golden file` | Giữ nguyên | Có thể chú thích là test so sánh contract đã chốt. |
| `lint`, `type-check`, `test` | Giữ nguyên | Tên script/gate. |
| `waiver` / `allow-list` | Giữ nguyên | Danh sách ngoại lệ có lý do. |

Nguyên tắc: dịch phần giải thích, giữ nguyên tên file, tên script, tên class/interface,
tên collection, tên event, tên header và thuật ngữ pattern/architecture.

