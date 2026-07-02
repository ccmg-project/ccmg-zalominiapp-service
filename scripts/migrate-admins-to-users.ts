/**
 * scripts/migrate-admins-to-users.ts
 *
 * Migrate tài khoản quản trị từ collection admins sang users.
 * Chạy: npx ts-node -r tsconfig-paths/register scripts/migrate-admins-to-users.ts
 */
import mongoose, { Schema, model } from 'mongoose';
import * as dotenv from 'dotenv';

dotenv.config();

const ADMIN_ROLES = ['admin', 'law'];

const log = {
  info: (message: string) => console.log(`[INFO] ${message}`),
  ok: (message: string) => console.log(`[OK] ${message}`),
  warn: (message: string) => console.warn(`[WARN] ${message}`),
  error: (message: string) => console.error(`[ERROR] ${message}`),
};

// Schema tối thiểu để migration không phụ thuộc vào Nest application context.
const AdminSchema = new Schema(
  {
    username: String,
    passwordHash: String,
    displayName: String,
    roles: [String],
    isActive: Boolean,
  },
  { timestamps: true },
);

const UserSchema = new Schema(
  {
    email: { type: String, unique: true, sparse: true },
    username: { type: String, unique: true, sparse: true },
    password: String,
    name: { type: String, required: true },
    displayName: String,
    provider: { type: String, default: 'email' },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    legacyAdminId: { type: String, unique: true, sparse: true },
    refreshTokens: { type: [String], default: [] },
  },
  { timestamps: true },
);

const RoleSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    description: String,
  },
  { timestamps: true },
);

const UserRoleSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
  },
  { timestamps: true },
);

UserRoleSchema.index({ userId: 1, roleId: 1 }, { unique: true });

const AdminModel = model('Admin', AdminSchema, 'admins');
const UserModel = model('User', UserSchema, 'users');
const RoleModel = model('Role', RoleSchema, 'roles');
const UserRoleModel = model('UserRole', UserRoleSchema, 'user_roles');

function normalizeUsername(value?: string | null): string {
  return value?.toString().trim().toLowerCase() || '';
}

function normalizeRoles(value: unknown): string[] {
  const roles = Array.isArray(value) ? value : ['admin'];
  const normalizedRoles = roles
    .map((role) => normalizeUsername(role?.toString()))
    .filter((role) => ADMIN_ROLES.includes(role));

  return normalizedRoles.length ? [...new Set(normalizedRoles)] : ['admin'];
}

async function ensureRoles(roleNames: string[]) {
  const roles = await Promise.all(
    roleNames.map((name) =>
      RoleModel.findOneAndUpdate(
        { name },
        {
          name,
          description:
            name === 'admin'
              ? 'Full access to admin system'
              : 'Learning content management access',
        },
        { upsert: true, new: true },
      ),
    ),
  );

  return new Map(roles.map((role) => [role.name, role]));
}

async function main() {
  const mongoUrl = process.env.MONGODB_URL;
  if (!mongoUrl) {
    log.error('Biến môi trường MONGODB_URL chưa được cấu hình.');
    process.exit(1);
  }

  await mongoose.connect(mongoUrl);
  log.ok('Đã kết nối MongoDB.');

  const roleMap = await ensureRoles(ADMIN_ROLES);
  const admins = await AdminModel.find({}).lean();
  log.info(`Tìm thấy ${admins.length} tài khoản trong collection admins.`);

  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const admin of admins) {
    const username = normalizeUsername(admin.username);
    if (!username || !admin.passwordHash) {
      skipped += 1;
      log.warn(`Bỏ qua admin thiếu username hoặc passwordHash: ${admin._id}`);
      continue;
    }

    const roles = normalizeRoles(admin.roles);
    const existingUser = await UserModel.findOne({
      $or: [{ legacyAdminId: admin._id.toString() }, { username }],
    });

    const user = await UserModel.findOneAndUpdate(
      existingUser
        ? { _id: existingUser._id }
        : { legacyAdminId: admin._id.toString() },
      {
        $set: {
          username,
          password: admin.passwordHash,
          name: admin.displayName || username,
          displayName: admin.displayName || username,
          provider: 'email',
          status: admin.isActive === false ? 'inactive' : 'active',
          legacyAdminId: admin._id.toString(),
        },
      },
      { upsert: true, new: true, runValidators: true },
    );

    if (existingUser) updated += 1;
    else created += 1;

    // Gán role bằng upsert để script có thể chạy lại an toàn.
    for (const roleName of roles) {
      const role = roleMap.get(roleName);
      if (!role) continue;

      await UserRoleModel.updateOne(
        { userId: user._id, roleId: role._id },
        { $set: { userId: user._id, roleId: role._id } },
        { upsert: true },
      );
    }
  }

  log.ok(
    `Hoàn tất migration. Created: ${created}, Updated: ${updated}, Skipped: ${skipped}.`,
  );
  await mongoose.disconnect();
}

main().catch(async (error) => {
  log.error('Migration thất bại.');
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
