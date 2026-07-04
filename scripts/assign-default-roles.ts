/**
 * assign-default-roles.ts
 *
 * Gán role mặc định "user" cho tất cả người dùng chưa có role trong hệ thống.
 * Chạy: npx ts-node scripts/assign-default-roles.ts
 */
import mongoose, { Schema, model } from 'mongoose';
import * as dotenv from 'dotenv';

dotenv.config();

// ─── Logger ──────────────────────────────────────────────────────────────────

const log = {
  info: (msg: string) => console.log(`  [INFO]  ${msg}`),
  ok: (msg: string) => console.log(`  [OK]    ${msg}`),
  warn: (msg: string) => console.log(`  [WARN]  ${msg}`),
  error: (msg: string) => console.error(`  [ERROR] ${msg}`),
  section: (msg: string) =>
    console.log(`\n${'─'.repeat(60)}\n  ${msg}\n${'─'.repeat(60)}`),
};

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const mongoUrl = process.env.MONGODB_URL;
  if (!mongoUrl) {
    log.error('Biến môi trường MONGODB_URL chưa được set.');
    process.exit(1);
  }

  log.section('Gán Role Mặc Định Cho User');
  log.info('Kết nối tới MongoDB...');

  try {
    await mongoose.connect(mongoUrl);
    log.ok('Kết nối thành công.');

    // 1. Định nghĩa Model (Inline để tránh phụ thuộc vào source code chính)
    const RoleModel =
      mongoose.models.Role || model('Role', new Schema({ name: String }), 'roles');
    const UserRoleModel =
      mongoose.models.UserRole ||
      model(
        'UserRole',
        new Schema(
          {
            userId: { type: mongoose.Schema.Types.ObjectId },
            roleId: { type: mongoose.Schema.Types.ObjectId },
          },
          { timestamps: true },
        ),
        'user_roles',
      );
    const UserModel =
      mongoose.models.User || model('User', new Schema({}), 'users');

    // 2. Tìm role "user"
    log.info('Đang tìm role "user"...');
    const userRole = await RoleModel.findOne({ name: 'user' });
    
    if (!userRole) {
      log.error('Không tìm thấy role "user" trong database.');
      log.info('Gợi ý: Hãy chạy script seed hoặc tạo role "user" trước.');
      process.exit(1);
    }
    log.ok(`Đã tìm thấy role "user" (ID: ${userRole._id})`);

    // 3. Lấy danh sách users
    const users = await UserModel.find({});
    log.info(`Tìm thấy ${users.length} users. Bắt đầu xử lý...`);

    let updatedCount = 0;
    for (const user of users) {
      const result = await UserRoleModel.updateOne(
        { userId: user._id, roleId: userRole._id },
        { $set: { userId: user._id, roleId: userRole._id } },
        { upsert: true }
      );
      
      if (result.upsertedCount > 0 || result.modifiedCount > 0) {
        updatedCount++;
      }
    }

    log.section('Kết Quả');
    log.ok(`Đã gán role cho ${updatedCount} users.`);
    log.info('Hoàn tất quá trình gán role.');

  } catch (err) {
    log.error('Đã xảy ra lỗi trong quá trình thực thi:');
    console.error(err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    log.info('Đã đóng kết nối MongoDB.\n');
  }
}

main().catch((err) => {
  log.error(`[FATAL] ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
