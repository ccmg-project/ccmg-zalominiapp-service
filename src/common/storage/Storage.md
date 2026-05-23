# Hướng Dẫn Kiến Trúc Lưu Trữ S3 (Storage Architecture Guide)

Tài liệu này giải thích thiết kế, luồng dữ liệu và các tiêu chuẩn bảo mật cho việc quản lý tài nguyên (hình ảnh thành tích, audio câu hỏi,...) trên AWS S3 trong dự án **CCMG**.

---

## 🛡️ Nguyên Tắc Thiết Kế & Bảo Mật

1. **Không lộ AWS Credentials ở Client:** 
   Tuyệt đối không lưu Access Key hay Secret Key ở Frontend (Zalo Mini App). Toàn bộ các khóa cấu hình bảo mật được lưu trữ tại `.env` ở Backend.
2. **S3 Bucket hoàn toàn Private:**
   Bucket không để chế độ công khai để tránh rò rỉ dữ liệu hoặc các cuộc tấn công quét file hàng loạt.
3. **Cơ chế Presigned URL:**
   Sử dụng URL được ký trước từ Server để cấp quyền tạm thời cho Client thực hiện các tác vụ đọc/ghi trực tiếp lên S3.

---

## ⚡ Luồng Tối Ưu Cho Ảnh Thành Tích (Achievement Images)
*Đặc tính: Ảnh tạm thời phục vụ tính năng Share Zalo Feed, không lưu DB, tự xóa sau 1 ngày nhờ S3 Lifecycle.*

Để tối ưu hóa hiệu năng và giảm tải kết nối, Client chỉ gọi **duy nhất 1 request tới backend** để lấy cùng lúc cả link upload và link share:

```mermaid
    Client: Chụp màn hình giao diện -> Base64
    Server: POST /v1/storage/presign-upload { contentType: 'image/png' }
    Server: 1. Tạo unique key (achivement-images/timestamp_random.png)
    Server: 2. Ký PUT URL (hết hạn trong 5 phút)
    Server: 3. Ký GET URL (hết hạn trong 1 giờ)
    Server: Trả về { presignedPutUrl, key, presignedGetUrl }
    Client: PUT binary Blob trực tiếp lên presignedPutUrl (sử dụng axios thô)
    Client: Truyền presignedGetUrl vào Zalo SDK Share Feed
```