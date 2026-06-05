# Kiến Trúc Lưu Trữ S3

Tài liệu này mô tả các endpoint và nguyên tắc lưu trữ file dùng chung trong backend.

## Nguyên Tắc

- Không trả AWS credentials cho client.
- Backend chịu trách nhiệm tạo key, upload trực tiếp hoặc cấp presigned URL.
- S3 public URL ưu tiên dùng `S3_PUBLIC_URL_PREFIX` hoặc `AWS_S3_CDN_URL`.
- Khi không có CDN prefix, URL public fallback theo dạng S3 chuẩn.

## Endpoint Presigned Upload

`POST /v1/storage/presign-upload`

Mục đích:

- Dùng cho client upload trực tiếp lên S3.
- Phù hợp với ảnh tạm thời hoặc file không cần đi qua backend.

Request body:

```json
{
  "contentType": "image/png",
  "fileName": "optional-image.png"
}
```

Response data:

```json
{
  "presignedPutUrl": "https://...",
  "key": "achievement-images/...",
  "presignedGetUrl": "https://..."
}
```

## Endpoint Upload Ảnh Editor Admin

`POST /v1/admin/upload/image`

Mục đích:

- Dùng cho editor admin upload ảnh tĩnh.
- Backend nhận file multipart, upload lên S3 và trả URL để frontend chèn vào nội dung.

Form-data:

```text
image: File
```

Response data:

```json
{
  "url": "https://cdn.example.com/editor-images/img_xxx.png",
  "key": "editor-images/img_xxx.png"
}
```

## Quyền Truy Cập

- Các endpoint storage dùng `@Permissions('create:storage')`.
- Admin role vẫn được bypass theo `PermissionGuard`.
- User không có permission tương ứng sẽ nhận lỗi 403.
