# CCMG Zalo Mini App Service - Merge Backend Guide

Tài liệu này mô tả thứ tự và cách merge `ccmg-admin-page-be` vào backend chủ `ccmg-zalominiapp-service`. Mục tiêu là chỉ còn một backend NestJS, giữ đúng logic nghiệp vụ, không tạo xử lý trùng lặp và dễ mở rộng về sau.

## Extraction readiness (SAD §3.1)

Trạng thái hiện tại của modular monolith (2026-07-14):

- Module boundaries enforced by `dependency-cruiser` (`npm run boundaries`) with
  `tsPreCompilationDeps: true`; known-violations baseline is empty.
- Every domain module exposes `src/modules/<module>/public-api.ts`.
- Collection ownership map: `docs/collection-ownership.md`.
- Domain events + transactional outbox + in-process dispatcher live under
  `src/common/events`; pilot vertical slice is **ExamCompleted → ranking**.
- Idempotency (`Idempotency-Key`) protects exam / custom-exam submit routes.
- Correlation id is seeded at the edge (`RequestIdMiddleware` + CLS) and stamped on
  outbox events / logs.
- External REST + Socket.IO contracts are frozen by `npm run test:contract`.
- Extraction dry-run for the `ranking` seam: `docs/extraction-dry-run.md`
  (~4–7 days: config + data movement, not a business-logic rewrite).

`q-broker-docs` / SAD markdown is not vendored in this repository; update the external
architecture docs when those sources are available. Local sources of truth are the
files under `docs/` and `specs/001-backend-extraction-readiness-vi/`.

## Backend chủ

`ccmg-zalominiapp-service` là backend chính sau khi merge.

- Giữ kiến trúc NestJS làm chuẩn.
- Không copy nguyên cấu trúc Express từ `ccmg-admin-page-be`.
- Chỉ migrate logic nghiệp vụ, schema, validator, service, config cần thiết.
- Ưu tiên mở rộng module đã có thay vì tạo module mới cùng chức năng.
- Merge từng nhóm module nhỏ, build kiểm tra ngay sau mỗi nhóm.

## Nguyên tắc merge

### Không tạo logic chồng chéo

Trước khi port một chức năng từ `ccmg-admin-page-be`, cần kiểm tra trong `ccmg-zalominiapp-service` đã có module, schema, service, guard, DTO, mapper, repository, constant hoặc util tương ứng chưa. Nếu đã có, mở rộng logic hiện tại thay vì tạo thêm service/schema mới chỉ vì source cũ có file riêng.

### Không port middleware Express trực tiếp

| Express backend cũ | NestJS backend chủ |
| --- | --- |
| `routes/*.js` | `*.controller.ts` |
| `controllers/*.js` | `*.controller.ts` và `*.service.ts` |
| `services/*.js` | `*.service.ts` |
| `models/*.js` | `schemas/*.schema.ts` hoặc schema hiện có |
| `validators/*.js` | `dto/*.dto.ts` |
| `middlewares/authenticate.js` | `JwtAuthGuard` |
| `middlewares/authorize.js` | `PermissionGuard` |
| `constants/*.js` | `constants/*.ts` |
| `config/*.js` | config service hoặc module cấu hình |

### Không để controller chứa nghiệp vụ

Controller chỉ nhận request, validate input qua DTO, gọi service và trả response. Logic nghiệp vụ phải nằm trong service hoặc repository để dễ test và dễ tái sử dụng.

### Không merge approval quá sớm

Approval workflow có staging DB, production DB và luồng duyệt dữ liệu nên phải merge sau CRUD chính. Nếu đưa approval vào quá sớm, lỗi sẽ khó tách giữa lỗi CRUD và lỗi workflow duyệt.

## Trạng thái nền tảng hiện tại

Nhóm nền tảng đã được ưu tiên xử lý trước:

- Auth người dùng.
- Admin auth.
- User.
- Role.
- User role.
- Permission.
- Admin account được migrate vào users.

Định hướng giữ lại:

- User là nguồn dữ liệu tài khoản chính.
- Admin là user có role/permission admin, không cần model admin riêng nếu không có yêu cầu nghiệp vụ đặc biệt.
- Auth thường và admin auth dùng chung service token.
- Admin auth vẫn có cookie riêng nếu admin frontend cần cookie.
- Permission được kiểm tra bằng guard NestJS thay cho middleware Express.

## Thứ tự merge tốt nhất

### 1. Auth, User, Admin, Role, Permission

Trạng thái: đã ưu tiên làm trước vì đây là nền tảng bắt buộc.

Mục tiêu:

- Một collection user chính.
- Admin account nằm trong users.
- Role và permission dùng chung cho mobile user và admin user.
- Auth thường, social auth và admin auth không lặp logic token.

Nguồn cũ cần đối chiếu:

- `ccmg-admin-page-be/src/models/Admin.js`
- `ccmg-admin-page-be/src/models/User.js`
- `ccmg-admin-page-be/src/controllers/authController.js`
- `ccmg-admin-page-be/src/services/auth`
- `ccmg-admin-page-be/src/middlewares/authenticate.js`
- `ccmg-admin-page-be/src/middlewares/authorize.js`
- `ccmg-admin-page-be/src/validators/authValidator.js`

Cách merge:

- Giữ `User` là entity chính.
- Thêm field admin cần thiết vào user nếu schema hiện tại còn thiếu.
- Gán role admin qua role/user-role.
- Dùng DTO NestJS thay validator Express.
- Dùng `JwtAuthGuard` và `PermissionGuard` thay middleware cũ.
- Chạy `npm run db:migrate-admins` khi cần đưa dữ liệu admin cũ sang hệ mới.

### 2. Config, Env, CORS, Security

Nên hoàn thiện ngay sau auth vì mọi module sau đều phụ thuộc config.

Mục tiêu:

- Một bộ biến môi trường thống nhất.
- Không nhầm DB test, DB production và DB approval.
- Không để secret, token, key nằm rải rác trong code.

Biến cần giữ và chuẩn hóa:

- `MONGODB_URL`: DB chính runtime hiện tại của backend chủ, đang dùng server test nếu môi trường là test/dev.
- `PRODUCTION_MONGODB_URI`: DB production, chỉ dùng cho approval apply/sync.
- `PRODUCTION_MONGODB_DB_NAME`: tên DB production nếu cần tách riêng khỏi URI.
- `APPROVAL_MONGODB_URI`: DB approval hoặc staging.
- `APPROVAL_MONGODB_DB_NAME`: DB chứa change request.
- `APPROVAL_DATA_MONGODB_DB_NAME`: DB chứa dữ liệu staging.
- `JWT_SECRET`, `JWT_REFRESH_SECRET`: secret token.
- `ACCESS_TOKEN_EXPIRES_IN`, `REFRESH_TOKEN_EXPIRES_IN`: thời gian token user.
- `ADMIN_ACCESS_TOKEN_EXPIRES_IN`, `ADMIN_REFRESH_TOKEN_EXPIRES_IN`: thời gian token admin.
- `BCRYPT_SALT_ROUNDS`: số vòng hash mật khẩu.
- `ALLOWED_ORIGINS`: danh sách domain được gọi API.

Cách merge:

- Map `MONGODB_URI` cũ của admin backend sang `PRODUCTION_MONGODB_URI` nếu đó là production DB.
- Không dùng production DB làm `MONGODB_URL` mặc định.
- Chuẩn hóa tên biến S3, JWT, Firebase, EverAI.
- Gom đọc env vào config service/helper tập trung nếu code hiện tại đang đọc trực tiếp ở nhiều nơi.

### 3. Storage, Upload, S3, Firebase

Merge sau config vì nhóm này phụ thuộc nhiều biến môi trường.

Mục tiêu:

- Một service upload dùng chung.
- Không để từng module tự xử lý S3/Firebase riêng.
- Tái sử dụng cho banner, video, image, audio, import/export.

Cách merge:

- Kiểm tra backend chủ đã có S3/storage service chưa.
- Nếu có, mở rộng service hiện tại.
- Nếu chưa có, tạo module storage riêng.
- Chuẩn hóa output upload gồm `url`, `key`, `mimeType`, `size`.
- Các module nghiệp vụ chỉ gọi storage service, không tự gọi SDK trực tiếp.

### 4. Dictionary và TTS Abbreviation

Merge trước question vì question/audio thường phụ thuộc nhóm này.

Mục tiêu:

- Chuẩn hóa dữ liệu từ điển, viết tắt, cấu hình TTS.
- Dùng chung cho question, audio và import dữ liệu.

Cách merge:

- Kiểm tra `src/modules/dictionaries` trong backend chủ.
- Mở rộng module hiện tại nếu đã có.
- Port validator cũ thành DTO.
- Port service xử lý dữ liệu sang Nest injectable service.
- Gắn permission admin cho route quản trị.

### 5. Announcement, Banner, Video Ads

Merge sau storage vì có upload media và URL public.

Mục tiêu:

- Chuyển nhóm quản trị nội dung hiển thị sang backend chủ.
- Giữ đúng logic sắp xếp, bật/tắt, trạng thái hiển thị.

Nguồn cũ cần đối chiếu:

- `ccmg-admin-page-be/src/services/announcement`
- `ccmg-admin-page-be/src/validators/announcementValidator.js`
- Controller/route announcement trong admin backend.
- Model announcement/banner/video nếu có.

Cách merge:

- Đọc route cũ để xác định API admin frontend đang gọi.
- Kiểm tra backend chủ đã có module tương ứng chưa.
- Nếu chưa có, tạo module riêng theo chuẩn NestJS.
- Tách service CRUD và service xử lý reorder.
- Gắn permission riêng cho create, update, delete, reorder, publish.
- Không gắn approval ở bước này nếu approval chưa merge.

### 6. Topic và Lesson

Merge sau content cơ bản để làm nền cho question, essay, exam.

Cách merge:

- So sánh schema cũ và schema hiện tại.
- Nếu field khác nhau, dùng mapper để không phá response cũ.
- Tách logic reorder riêng.
- Gắn permission theo từng nhóm thao tác.

### 7. Question

Merge sau dictionary, TTS, topic và lesson.

Cách merge:

- Không port toàn bộ logic vào một service quá lớn.
- Tách CRUD, validation nghiệp vụ, TTS/audio, import/export nếu cần.
- Dùng DTO cho create/update/filter.
- Gắn permission theo action.
- Chỉ merge approval sau khi CRUD ổn định.

### 8. Essay

Merge sau question vì có thể dùng chung topic/lesson, upload và permission.

Cách merge:

- So sánh schema với backend chủ.
- Port route admin theo chuẩn controller NestJS.
- Tách service xử lý nội dung và service xử lý media nếu cần.
- Gắn permission admin.

### 9. Exam

Merge sau question và essay.

Cách merge:

- Merge schema exam trước.
- Merge service cấu hình đề.
- Merge service gán câu hỏi vào đề.
- Kiểm tra logic tính điểm, số câu, trạng thái publish.
- Gắn permission admin.

### 10. Import, Export, Bulk Jobs

Merge sau khi các module dữ liệu chính đã ổn định.

Cách merge:

- Xác định file format cũ admin frontend đang dùng.
- Tạo service import/export riêng.
- Validate dữ liệu trước khi ghi DB.
- Log lỗi theo từng dòng hoặc từng record.
- Không ghi trực tiếp vào production DB.

### 11. Approval Workflow

Merge sau CRUD và import/export.

Cách merge:

- Tạo module approval riêng.
- Không nhúng approval trực tiếp vào từng controller.
- Dùng service hoặc decorator để bọc các thao tác cần duyệt.
- Dùng `APPROVAL_MODULES` để bật/tắt theo module.
- Dùng `PRODUCTION_MONGODB_URI` cho thao tác apply production.
- Dùng `APPROVAL_MONGODB_URI` và `APPROVAL_DATA_MONGODB_DB_NAME` cho staging/change request.

### 12. Cron, Background Jobs, Sync

Merge cuối cùng để tránh job cũ ghi nhầm DB hoặc chạy trên schema chưa hoàn chỉnh.

Cách merge:

- Liệt kê toàn bộ job cũ.
- Xác định job nào còn cần thiết.
- Kiểm tra job đang đọc/ghi DB nào.
- Port sang service hoặc scheduler theo chuẩn NestJS.
- Thêm điều kiện bật/tắt bằng env nếu cần.

## Quy trình merge một module cụ thể

1. Đọc route cũ để xác định URL, method, middleware, validator, controller và service được gọi.
2. Đọc model/schema cũ để xác định collection, field bắt buộc, unique, enum, reference, index, soft delete và timestamp.
3. So sánh với backend chủ để biết đã có module, schema, service, API mobile/admin và response tương ứng chưa.
4. Quyết định mở rộng module hiện tại, tạo admin controller riêng hoặc tạo module mới nếu domain chưa tồn tại.
5. Port validator Express thành DTO như `CreateXRequestDto`, `UpdateXRequestDto`, `FilterXRequestDto`, `ReorderXRequestDto`.
6. Port service nghiệp vụ, giữ controller mỏng và không đọc env trực tiếp ở nhiều nơi.
7. Gắn `JwtAuthGuard`, `PermissionGuard` và permission theo action.
8. Cập nhật seed/script permission nếu có permission mới.
9. Chạy build trước khi merge module tiếp theo.

## Checklist sau mỗi module

- Không còn import từ file Express cũ.
- Không tạo schema trùng collection.
- Không có service cùng chức năng bị lặp.
- DTO validate đủ create/update/filter.
- Controller đã gắn guard xác thực.
- Route admin đã gắn permission.
- Env cần thiết đã được gom vào `.env`.
- Build pass.
- API response không phá admin frontend hiện tại.
- Nếu có dữ liệu cũ, đã có kế hoạch migrate hoặc sync.

## Script và lệnh quan trọng

Build:

```bash
npm run build
```

Format:

```bash
npm run format
```

Lint:

```bash
npm run lint
```

Migrate admin sang users:

```bash
npm run db:migrate-admins
```

Sync hoặc transfer dữ liệu:

```bash
npm run db:sync
npm run db:transfer
```

Chỉ chạy các script DB sau khi đã kiểm tra đúng biến môi trường, đặc biệt là `MONGODB_URL`, `SOURCE_MONGODB_URL`, `TARGET_MONGODB_URL`, `PRODUCTION_MONGODB_URI` và `APPROVAL_MONGODB_URI`.

## Lưu ý về database

Backend chủ dùng `MONGODB_URL` làm DB runtime chính. Nếu hiện tại `MONGODB_URL` là server test thì giữ nguyên như vậy cho môi trường test/dev. Không gán production DB của admin backend vào `MONGODB_URL`, vì backend sẽ ghi trực tiếp vào production khi chạy API thường.

Production DB cũ của `ccmg-admin-page-be` nên đưa vào:

```env
PRODUCTION_MONGODB_URI=
PRODUCTION_MONGODB_DB_NAME=
```

DB approval hoặc staging nên đưa vào:

```env
APPROVAL_MONGODB_URI=
APPROVAL_MONGODB_DB_NAME=
APPROVAL_DATA_MONGODB_DB_NAME=
```

Quy tắc sử dụng:

- API runtime dùng `MONGODB_URL`.
- Approval staging dùng `APPROVAL_MONGODB_URI`.
- Approval apply/sync production dùng `PRODUCTION_MONGODB_URI`.
- Script migrate phải được kiểm tra hướng dữ liệu trước khi chạy.

## Lưu ý về auth và permission

Sau khi admin account được migrate vào users, không nên duy trì hai hệ auth độc lập.

Nên giữ:

- Auth người dùng cho mobile/Zalo/social/email.
- Admin auth cho admin page, nhưng dùng chung token service và user model.
- Role và permission dùng chung.
- Admin cookie dùng riêng nếu admin frontend cần cookie.

Không nên giữ:

- Model admin riêng nếu không còn nhu cầu nghiệp vụ đặc biệt.
- Middleware `authenticate.js` và `authorize.js` kiểu Express.
- Token helper trùng nhau giữa auth thường, social auth và admin auth.
- Gán default role lặp lại trong nhiều service.

## Lưu ý về comment code

Khi thêm code mới, comment nên dùng tiếng Việt có dấu và mô tả đúng vai trò kỹ thuật:

- Comment ngắn, rõ, không kể lại lịch sử thay đổi.
- Không viết comment kiểu “đã merge”, “đã sửa”, “AI thực hiện”.
- Comment ở đầu hàm hoặc đoạn logic có điều kiện nghiệp vụ quan trọng.
- Không comment tràn lan cho dòng code hiển nhiên.

Ví dụ tốt:

```ts
// Chuẩn hóa điều kiện lọc để tránh truyền giá trị rỗng xuống truy vấn.
const normalizedFilter = this.normalizeFilter(filter);
```

Ví dụ không nên:

```ts
// Đoạn này được thêm khi merge từ backend admin cũ.
```

## Thứ tự ưu tiên thực tế

Nếu cần tiếp tục merge ngay, thứ tự thực tế nên là:

1. Hoàn tất config/env/security.
2. Merge storage/upload.
3. Merge dictionary/TTS abbreviation.
4. Merge announcement/banner/video ads.
5. Merge topic/lesson.
6. Merge question.
7. Merge essay.
8. Merge exam.
9. Merge import/export.
10. Merge approval workflow.
11. Merge ![alt text](image.png).

Thứ tự này giảm rủi ro vì các module sau phụ thuộc dữ liệu và service của module trước. Approval để gần cuối giúp tránh việc CRUD đang chưa ổn định nhưng đã bị bọc thêm workflow duyệt phức tạp.
