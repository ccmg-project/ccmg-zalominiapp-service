# Ranking & Point System Plan

## Summary

Module `ranking` quản lý việc cộng Point, cập nhật Tier, lưu lịch sử giao dịch điểm, chống cộng trùng, giới hạn điểm mỗi ngày và cung cấp leaderboard Top 100.

Module này là module nghiệp vụ độc lập. Các module khác như `auth`, `exams`, `custom-exams`, `lessons`, mission hoặc streak gọi qua `RankingService.awardPoints()`.

## Key Changes

- Thêm module mới `src/modules/ranking`.
- Cấu trúc theo hướng giống `exams`:
  - `controllers`: API user và admin.
  - `dto`: query/payload request.
  - `interfaces`: contract nghiệp vụ và repository.
  - `repositories`: Mongo query.
  - `schemas`: Mongoose schemas.
  - `services`: business logic.
- Thêm các service chính:
  - `RankingService`: API nội bộ để cộng điểm theo learning event.
  - `RankingConfigService`: đọc/cập nhật cấu hình Point, Tier và daily cap.
  - `LeaderboardService`: tính Top 100, rank cá nhân và progress lên tier tiếp theo.
- Thêm các collection MongoDB:
  - `ranking_configs`: tier thresholds, point rules, daily cap.
  - `user_ranking_profiles`: tổng điểm và tier hiện tại theo user.
  - `point_transactions`: ledger bất biến cho mọi giao dịch điểm.
- Không thêm `totalPoints` hoặc `tier` vào `User` trong v1.

## APIs & Interfaces

- Internal service:
  - `awardPoints(input: AwardPointInput): Promise<AwardPointResult>`
  - `AwardPointInput`: `userId`, `eventType`, `sourceId`, `idempotencyKey?`, `metadata?`, `occurredAt?`
  - `AwardPointResult`: `requestedPoints`, `awardedPoints`, `totalPoints`, `tier`, `tierChanged`, `dailyCapReached`, `dailyCapApplied`
- User endpoints:
  - `GET /v1/ranking/me`
  - `GET /v1/ranking/leaderboard`
  - `GET /v1/ranking/transactions`
- Admin endpoints:
  - `GET /v1/admin/ranking/config`
  - `PATCH /v1/admin/ranking/config`
- Permissions:
  - User ranking endpoints dùng `read:ranking`.
  - Admin config endpoints dùng `read:ranking-config` và `update:ranking-config`.
  - Role `user` không được cấp `create:ranking`, `update:ranking`, `delete:ranking`, `read:ranking-config`, `update:ranking-config`.

## Business Rules

- Tier được tính bằng threshold cao nhất nhỏ hơn hoặc bằng `totalPoints`.
- Cộng điểm và cập nhật tier chạy trong cùng MongoDB transaction.
- Mỗi event có `idempotencyKey` duy nhất để chống cộng trùng.
- Nếu 2 request cùng `idempotencyKey` chạy song song, duplicate key `E11000` được map về duplicate result thay vì trả lỗi 500.
- Daily cap mặc định là `3000` point/ngày.
- Nếu request vượt daily cap, hệ thống chỉ cộng phần điểm còn lại và vẫn ghi transaction.
- Nếu user đã đạt daily cap, hệ thống ghi transaction với `awardedPoints=0`.
- Leaderboard sort theo tier cao hơn, total point cao hơn, thời điểm đạt tier sớm hơn, thời điểm nhận điểm sớm hơn, thời điểm tạo user sớm hơn.

## Default Point Rules

- Daily login: 10
- Video lesson complete: 30
- Interactive lesson complete: 60
- Correct question: 2 mỗi câu
- Practice complete từ 60%: 80
- Practice từ 90%: thêm 20
- Practice 100%: thêm 50
- Mock exam submit hợp lệ: 120
- Mock exam passed: thêm 80
- Mini game complete: 40
- Mini game first completion: thêm 20
- Mini game perfect: thêm 30
- Daily mission: 100
- Weekly mission: 500
- Learning streak 3/7/15/30 ngày: 50/150/300/700

## Integration Points

- `auth`: sau login thành công, gọi `awardPoints` cho daily login bằng key theo ngày.
- `exams`: sau khi lưu `ExamHistory`, gọi point service với `historyId`.
- `custom-exams`: sau khi lưu `ExamHistory`, gọi point service với `historyId`.
- Mission/streak chưa có module riêng; v1 chỉ expose event contract để tích hợp sau.

## Test Plan

- Unit test `RankingService`:
  - Lần đầu cộng điểm tạo profile mặc định.
  - Không cộng trùng cùng `idempotencyKey`.
  - Duplicate key khi request song song trả duplicate result ổn định.
  - Daily cap cắt điểm đúng khi còn một phần quota.
- Unit test `LeaderboardService`:
  - Sort đúng theo tier, point, thời điểm đạt tier và user createdAt.
  - User ngoài Top 100 vẫn lấy được rank cá nhân.
- Integration/e2e:
  - Login chỉ cộng daily login một lần mỗi ngày.
  - Submit exam/custom exam tạo transaction điểm.
  - Admin update config và lần cộng điểm sau dùng cấu hình mới.

## Assumptions

- UI profile/leaderboard do frontend xử lý bằng response API.
- Local integration test cần MongoDB replica set nếu cần verify transaction thật.
- Mission/streak chưa có module riêng, v1 chỉ expose event contract để tích hợp sau.
