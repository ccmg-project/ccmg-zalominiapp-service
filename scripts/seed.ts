/**
 * scripts/seed.ts
 *
 * Seeds sample data:
 *   - Roles       : admin, law, user
 *   - Permissions : admin → full CRUD on all resources
 *                   law   → full CRUD on learning resources
 *                   user  → read on all resources
 *   - Users       : 1 admin (email) + 2 regular users (email + zalo)
 *   - UserRoles   : wires each user to the correct role
 *
 * Run:
 *   npx ts-node -r tsconfig-paths/register scripts/seed.ts
 *
 * Requires MONGODB_URL in environment / .env
 */

import mongoose, { Schema, model, Types } from 'mongoose';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
dotenv.config();

// ─────────────────────────────────────────────────────────────────────────────
// Inline Mongoose schemas (mirrors src schemas, no NestJS DI needed)
// ─────────────────────────────────────────────────────────────────────────────

// ── Role ──────────────────────────────────────────────────────────────────────
const RoleSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    description: { type: String },
  },
  { timestamps: true },
);
const RoleModel = model('Role', RoleSchema);

// ── Permission ────────────────────────────────────────────────────────────────
const PermissionSchema = new Schema(
  {
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
    action: { type: String, required: true },
    resource: { type: String, required: true },
    allowed: { type: Boolean, default: true },
  },
  { timestamps: true },
);
PermissionSchema.index({ roleId: 1, action: 1, resource: 1 }, { unique: true });
const PermissionModel = model('Permission', PermissionSchema);

// ── User ──────────────────────────────────────────────────────────────────────
const UserSchema = new Schema(
  {
    email: { type: String, unique: true, sparse: true },
    username: { type: String, unique: true, sparse: true },
    password: { type: String },
    name: { type: String, required: true },
    displayName: { type: String },
    phoneNumber: { type: String },
    gender: { type: String, enum: ['male', 'female', 'other'] },
    bod: { type: Date },
    avatar: { type: String },
    provider: {
      type: String,
      enum: ['email', 'zalo', 'google', 'facebook', 'apple'],
      required: true,
    },
    zaloId: { type: String, unique: true, sparse: true },
    googleId: { type: String, unique: true, sparse: true },
    facebookId: { type: String, unique: true, sparse: true },
    appleId: { type: String, unique: true, sparse: true },
    status: { type: String, enum: ['active', 'inactive'], default: 'active' },
    refreshTokens: { type: [String], default: [] },
  },
  { timestamps: true },
);
const UserModel = model('User', UserSchema);

// ── UserRole ──────────────────────────────────────────────────────────────────
const UserRoleSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
  },
  { timestamps: true },
);
UserRoleSchema.index({ userId: 1, roleId: 1 }, { unique: true });
const UserRoleModel = model('UserRole', UserRoleSchema);

// ─────────────────────────────────────────────────────────────────────────────
// Seed data definitions
// ─────────────────────────────────────────────────────────────────────────────

const SALT_ROUNDS = 10;

const ACTIONS = ['create', 'read', 'update', 'delete'] as const;
const RESOURCES = [
  'courses',
  'topics',
  'lessons',
  'essays',
  'exams',
  'questions',
  'announcements',
  'users',
  'roles',
  'permissions',
  'wrong-questions',
  'banners',
  'dictionaries',
  'flashcards',
  'bookmarks',
  'video-ads',
  'registration',
  'storage',
  'custom-exams',
  'notifications',
] as const;

type Action = (typeof ACTIONS)[number];
type Resource = (typeof RESOURCES)[number];

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function log(emoji: string, msg: string) {
  console.log(`${emoji}  ${msg}`);
}

function section(title: string) {
  console.log(`\n${'─'.repeat(60)}`);
  console.log(`  ${title}`);
  console.log('─'.repeat(60));
}

// ─────────────────────────────────────────────────────────────────────────────
// Seed functions
// ─────────────────────────────────────────────────────────────────────────────

async function seedRoles(): Promise<{
  adminRole: any;
  lawRole: any;
  userRole: any;
}> {
  section('Roles');

  const roleDefs = [
    { name: 'admin', description: 'Full access to all resources' },
    { name: 'law', description: 'Learning content management access' },
    { name: 'user', description: 'Standard read-only access' },
  ];

  const [adminRole, lawRole, userRole] = await Promise.all(
    roleDefs.map((r) =>
      RoleModel.findOneAndUpdate({ name: r.name }, r, {
        upsert: true,
        new: true,
      }),
    ),
  );

  log('✅', `admin role  → ${adminRole!._id}`);
  log('✅', `law   role  → ${lawRole!._id}`);
  log('✅', `user  role  → ${userRole!._id}`);

  return { adminRole, lawRole, userRole };
}

async function seedPermissions(
  adminRoleId: Types.ObjectId,
  lawRoleId: Types.ObjectId,
  userRoleId: Types.ObjectId,
) {
  section('Permissions');

  // Admin: full CRUD on every resource
  const adminPerms: {
    roleId: Types.ObjectId;
    action: Action;
    resource: Resource;
    allowed: boolean;
  }[] = RESOURCES.flatMap((resource) =>
    ACTIONS.map((action) => ({
      roleId: adminRoleId,
      action,
      resource,
      allowed: true,
    })),
  );

  // User: read-only on every resource
  const userPerms = RESOURCES.map((resource) => ({
    roleId: userRoleId,
    action: 'read' as Action,
    resource,
    allowed: true,
  }));
  // custom thêm cho user: cho phép update và delete trên wrong-questions,
  // create và delete trên bookmarks, create trên registration, upload trên storage,
  // và đầy đủ CRUD trên custom-exams
  const extraUserPerms = [
    { roleId: userRoleId, action: 'update' as Action, resource: 'wrong-questions' as Resource, allowed: true },
    { roleId: userRoleId, action: 'delete' as Action, resource: 'wrong-questions' as Resource, allowed: true },
    { roleId: userRoleId, action: 'create' as Action, resource: 'bookmarks' as Resource, allowed: true },
    { roleId: userRoleId, action: 'delete' as Action, resource: 'bookmarks' as Resource, allowed: true },
    { roleId: userRoleId, action: 'create' as Action, resource: 'registration' as Resource, allowed: true },
    { roleId: userRoleId, action: 'create' as Action, resource: 'storage' as Resource, allowed: true },
    { roleId: userRoleId, action: 'create' as Action, resource: 'custom-exams' as Resource, allowed: true },
    { roleId: userRoleId, action: 'update' as Action, resource: 'custom-exams' as Resource, allowed: true },
    { roleId: userRoleId, action: 'delete' as Action, resource: 'custom-exams' as Resource, allowed: true },
    
  ];

  // Law được phép quản trị nhóm học liệu, không quản lý user/role/permission.
  const lawResources: Resource[] = [
    'courses',
    'topics',
    'lessons',
    'essays',
    'exams',
    'questions',
    'dictionaries',
    'announcements',
    'storage',
  ];
  const lawPerms = lawResources.flatMap((resource) =>
    ACTIONS.map((action) => ({
      roleId: lawRoleId,
      action,
      resource,
      allowed: true,
    })),
  );

  const ops = [...adminPerms, ...lawPerms, ...userPerms, ...extraUserPerms].map((p) => ({
    updateOne: {
      filter: { roleId: p.roleId, action: p.action, resource: p.resource },
      update: { $set: p },
      upsert: true,
    },
  }));

  const result = await PermissionModel.bulkWrite(ops);
  log(
    '✅',
    `admin permissions upserted: ${ACTIONS.length * RESOURCES.length} (full CRUD × ${RESOURCES.length} resources)`,
  );
  log(
    '✅',
    `law   permissions upserted: ${ACTIONS.length * lawResources.length} (full CRUD × ${lawResources.length} resources)`,
  );
  log(
    '✅',
    `user  permissions upserted: ${RESOURCES.length} (read × ${RESOURCES.length} resources)`,
  );
  log(
    '📊',
    `bulkWrite → upserted: ${result.upsertedCount}, modified: ${result.modifiedCount}`,
  );
}

async function seedUsers(): Promise<{
  adminUser: any;
  emailUser: any;
  zaloUser: any;
}> {
  section('Users');

  const adminPassword = await bcrypt.hash('Admin@123', SALT_ROUNDS);
  const userPassword = await bcrypt.hash('User@123', SALT_ROUNDS);

  const adminUser = await UserModel.findOneAndUpdate(
    { email: 'admin@ccmg.vn' },
    {
      email: 'admin@ccmg.vn',
      username: 'admin',
      password: adminPassword,
      name: 'CCMG Admin',
      displayName: 'CCMG Admin',
      phoneNumber: '0900000001',
      gender: 'male',
      provider: 'email',
      status: 'active',
      avatar:
        'https://ui-avatars.com/api/?name=Admin&background=FF6B35&color=fff',
    },
    { upsert: true, new: true },
  );
  log(
    '✅',
    `admin user  → ${adminUser!._id}  (username: admin / Admin@123)`,
  );

  const emailUser = await UserModel.findOneAndUpdate(
    { email: 'nguyen.van.an@gmail.com' },
    {
      email: 'nguyen.van.an@gmail.com',
      password: userPassword,
      name: 'Nguyễn Văn An',
      phoneNumber: '0912345678',
      gender: 'male',
      bod: new Date('2000-05-15'),
      provider: 'email',
      avatar:
        'https://ui-avatars.com/api/?name=Nguyen+Van+An&background=4A90E2&color=fff',
    },
    { upsert: true, new: true },
  );
  log(
    '✅',
    `email user  → ${emailUser!._id}  (email: nguyen.van.an@gmail.com / User@123)`,
  );

  const zaloUser = await UserModel.findOneAndUpdate(
    { zaloId: 'zalo_sample_001' },
    {
      zaloId: 'zalo_sample_001',
      name: 'Trần Thị Bình',
      phoneNumber: '0987654321',
      gender: 'female',
      bod: new Date('1998-08-20'),
      provider: 'zalo',
      avatar:
        'https://ui-avatars.com/api/?name=Tran+Thi+Binh&background=7ED321&color=fff',
    },
    { upsert: true, new: true },
  );
  log('✅', `zalo  user  → ${zaloUser!._id}  (zaloId: zalo_sample_001)`);

  return { adminUser, emailUser, zaloUser };
}

async function seedUserRoles(
  adminUser: any,
  emailUser: any,
  zaloUser: any,
  adminRole: any,
  userRole: any,
) {
  section('UserRoles');

  const mappings = [
    {
      userId: adminUser._id,
      roleId: adminRole._id,
      label: 'admin → admin role',
    },
    {
      userId: emailUser._id,
      roleId: userRole._id,
      label: 'emailUser → user role',
    },
    {
      userId: zaloUser._id,
      roleId: userRole._id,
      label: 'zaloUser  → user role',
    },
  ];

  const ops = mappings.map((m) => ({
    updateOne: {
      filter: { userId: m.userId, roleId: m.roleId },
      update: { $set: { userId: m.userId, roleId: m.roleId } },
      upsert: true,
    },
  }));

  await UserRoleModel.bulkWrite(ops);
  mappings.forEach((m) => log('✅', m.label));
}

// ─────────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  const mongoUrl = process.env.MONGODB_URL;
  if (!mongoUrl) {
    console.error('❌  MONGODB_URL is not set');
    process.exit(1);
  }

  console.log('\n🌱  CCMG — Seed Script');
  console.log(`🔗  Connecting to MongoDB…`);
  await mongoose.connect(mongoUrl);
  log('✅', 'Connected');

  const { adminRole, lawRole, userRole } = await seedRoles();
  await seedPermissions(adminRole!._id, lawRole!._id, userRole!._id);
  const { adminUser, emailUser, zaloUser } = await seedUsers();
  await seedUserRoles(adminUser, emailUser, zaloUser, adminRole, userRole);

  section('Summary');
  console.log(`
  Roles
    admin  id : ${adminRole!._id}
    law    id : ${lawRole!._id}
    user   id : ${userRole!._id}

  Users
    Admin    : username admin          password: Admin@123
    Email    : nguyen.van.an@gmail.com password: User@123
    Zalo     : zaloId = zalo_sample_001

  Permissions
    admin → create/read/update/delete on ${RESOURCES.length} resources (${ACTIONS.length * RESOURCES.length} rows)
    law   → create/read/update/delete on learning resources
    user  → read on ${RESOURCES.length} resources + extra (wrong-questions, bookmarks, registration, storage)
  `);

  await mongoose.disconnect();
  log('✅', 'Done — disconnected from MongoDB\n');
}

main().catch((err) => {
  console.error('❌  Seed failed:', err);
  process.exit(1);
});
