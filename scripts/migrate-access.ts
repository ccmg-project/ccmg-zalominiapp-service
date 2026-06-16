/**
 * migrate-access.ts
 *
 * Seed access data for roles, permissions, rolepermissions and userroles.
 * This script does not create default user accounts.
 *
 * Run: npx ts-node -r tsconfig-paths/register scripts/migrate-access.ts
 */
import mongoose, { Schema, model, Types } from 'mongoose';
import * as dotenv from 'dotenv';
import { isForbiddenForUserRole } from '../src/modules/permissions/constants/access-policy.constant';
import { PERMISSION_REGISTRY } from '../src/modules/permissions/constants/permission-registry.constant';

dotenv.config();

type SystemRoleName = 'admin' | 'law' | 'user';

type RoleRecord = {
  _id: Types.ObjectId;
  name: SystemRoleName;
};

type PermissionRecord = {
  _id: Types.ObjectId;
  key: string;
  action: string;
  resource: string;
};

type UserRecord = {
  _id: Types.ObjectId;
  username?: string | null;
  email?: string | null;
  legacyAdminId?: string | null;
};

type AdminRecord = {
  _id: Types.ObjectId;
  roles?: string[] | null;
};

const SYSTEM_ROLES: Record<
  SystemRoleName,
  { name: SystemRoleName; description: string }
> = {
  admin: {
    name: 'admin',
    description: 'Full access to admin system',
  },
  law: {
    name: 'law',
    description: 'Learning content management access',
  },
  user: {
    name: 'user',
    description: 'Default mobile user access',
  },
};

const LAW_ALLOWED_RESOURCES = new Set([
  'announcements',
  'courses',
  'dictionaries',
  'essays',
  'exams',
  'lessons',
  'questions',
  'storage',
  'topics',
]);

const LAW_EXTRA_PERMISSION_KEYS = new Set(['read:question-bank']);

const USER_READ_RESOURCES = new Set([
  'announcements',
  'banners',
  'bookmarks',
  'courses',
  'custom-exams',
  'dictionaries',
  'essays',
  'exams',
  'flashcards',
  'lessons',
  'questions',
  'registration',
  'storage',
  'topics',
  'video-ads',
  'wrong-questions',
]);

const USER_EXTRA_PERMISSION_KEYS = new Set([
  'create:bookmarks',
  'delete:bookmarks',
  'create:custom-exams',
  'update:custom-exams',
  'delete:custom-exams',
  'create:registration',
  'create:storage',
  'update:wrong-questions',
  'delete:wrong-questions',
]);

// --- Inline Schemas ---------------------------------------------------------
// Minimal schemas keep the script independent from the NestJS application.

const PermissionSchema = new Schema(
  {
    key: { type: String, unique: true, sparse: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role' },
    allowed: { type: Boolean, default: true },
    action: { type: String, required: true },
    resource: { type: String, required: true },
    description: { type: String, default: '' },
    group: { type: String, default: 'general' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
PermissionSchema.index({ key: 1 }, { unique: true, sparse: true });

const RoleSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    description: { type: String },
    isSystem: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

const RolePermissionSchema = new Schema(
  {
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
    permissionId: {
      type: Schema.Types.ObjectId,
      ref: 'Permission',
      required: true,
    },
  },
  { timestamps: true },
);
RolePermissionSchema.index({ roleId: 1 });
RolePermissionSchema.index({ permissionId: 1 });
RolePermissionSchema.index({ roleId: 1, permissionId: 1 }, { unique: true });

const UserSchema = new Schema(
  {
    email: String,
    username: String,
    legacyAdminId: String,
  },
  { timestamps: true, strict: false },
);

const AdminSchema = new Schema(
  {
    roles: [String],
  },
  { timestamps: true, strict: false },
);

const UserRoleSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role', required: true },
  },
  { timestamps: true },
);
UserRoleSchema.index({ userId: 1 });
UserRoleSchema.index({ userId: 1, roleId: 1 }, { unique: true });

// --- Models ----------------------------------------------------------------

const PermissionModel = model('Permission', PermissionSchema, 'permissions');
const RoleModel = model('Role', RoleSchema, 'roles');
const RolePermissionModel = model(
  'RolePermission',
  RolePermissionSchema,
  'rolepermissions',
);
const UserModel = model('User', UserSchema, 'users');
const AdminModel = model('Admin', AdminSchema, 'admins');
const UserRoleModel = model('UserRole', UserRoleSchema, 'userroles');

// --- Helpers ---------------------------------------------------------------

function normalize(value?: string | null): string {
  return value?.trim().toLowerCase() || '';
}

function getPermissionKeysForRole(roleName: SystemRoleName): string[] {
  if (roleName === 'admin') {
    return PERMISSION_REGISTRY.map((permission) => permission.key);
  }

  if (roleName === 'law') {
    return PERMISSION_REGISTRY.filter(
      (permission) =>
        LAW_ALLOWED_RESOURCES.has(permission.resource) ||
        LAW_EXTRA_PERMISSION_KEYS.has(permission.key),
    ).map((permission) => permission.key);
  }

  return PERMISSION_REGISTRY.filter(
    (permission) =>
      (permission.action === 'read' &&
        USER_READ_RESOURCES.has(permission.resource)) ||
      USER_EXTRA_PERMISSION_KEYS.has(permission.key),
  )
    .filter((permission) => !isForbiddenForUser(permission))
    .map((permission) => permission.key);
}

function isForbiddenForUser(
  permission: PermissionRecord | (typeof PERMISSION_REGISTRY)[number],
): boolean {
  return isForbiddenForUserRole(permission);
}

function normalizeAdminRoles(value?: string[] | null): SystemRoleName[] {
  const roles = Array.isArray(value) ? value : ['admin'];
  const normalizedRoles = roles
    .map((role) => normalize(role))
    .filter(
      (role): role is SystemRoleName => role === 'admin' || role === 'law',
    );

  return normalizedRoles.length ? [...new Set(normalizedRoles)] : ['admin'];
}

function getFallbackRoleNames(user: UserRecord): SystemRoleName[] {
  const username = normalize(user.username);
  const email = normalize(user.email);
  const identifiers = [username, email].filter(Boolean);

  if (
    identifiers.some((value) => value === 'admin' || value.startsWith('admin@'))
  ) {
    return ['admin'];
  }

  if (
    identifiers.some((value) => value === 'law' || value.startsWith('law@'))
  ) {
    return ['law'];
  }

  return ['user'];
}

/**
 * Sync the permission registry from source code into database.
 * Upsert by key so this script is safe to run multiple times.
 */
async function syncPermissionRegistry() {
  await PermissionModel.bulkWrite(
    PERMISSION_REGISTRY.map((permission) => ({
      updateOne: {
        filter: { key: permission.key },
        update: {
          $set: {
            key: permission.key,
            action: permission.action,
            resource: permission.resource,
            group: permission.group,
            description: permission.description,
            isActive: true,
          },
        },
        upsert: true,
      },
    })),
  );
}

/**
 * Ensure default roles exist and are protected as system roles.
 */
async function ensureSystemRoles(): Promise<
  Record<SystemRoleName, RoleRecord>
> {
  const roles = await Promise.all(
    Object.values(SYSTEM_ROLES).map((role) =>
      RoleModel.findOneAndUpdate(
        { name: role.name },
        {
          $set: {
            name: role.name,
            description: role.description,
            isSystem: true,
            isActive: true,
          },
        },
        { upsert: true, new: true },
      ).lean<RoleRecord>(),
    ),
  );

  await RoleModel.updateMany(
    { isActive: { $exists: false } },
    { $set: { isActive: true } },
  );

  return roles.reduce(
    (acc, role) => {
      acc[role.name] = role;
      return acc;
    },
    {} as Record<SystemRoleName, RoleRecord>,
  );
}

/**
 * Seed default role-permission mappings.
 * The user role is explicitly stripped from access-management permissions.
 */
async function seedDefaultRolePermissions(
  roles: Record<SystemRoleName, RoleRecord>,
) {
  const permissions = await PermissionModel.find({
    key: { $in: PERMISSION_REGISTRY.map((permission) => permission.key) },
  }).lean<PermissionRecord[]>();
  const permissionByKey = new Map(
    permissions.map((permission) => [permission.key, permission]),
  );

  const userForbiddenPermissionIds = permissions
    .filter((permission) => isForbiddenForUser(permission))
    .map((permission) => permission._id);

  if (userForbiddenPermissionIds.length) {
    await RolePermissionModel.deleteMany({
      roleId: roles.user._id,
      permissionId: { $in: userForbiddenPermissionIds },
    });
  }

  const mappings = (Object.keys(SYSTEM_ROLES) as SystemRoleName[]).flatMap(
    (roleName) =>
      getPermissionKeysForRole(roleName)
        .map((key) => permissionByKey.get(key))
        .filter((permission): permission is PermissionRecord =>
          Boolean(permission),
        )
        .map((permission) => ({
          roleId: roles[roleName]._id,
          permissionId: permission._id,
        })),
  );

  if (!mappings.length) return 0;

  await RolePermissionModel.bulkWrite(
    mappings.map((mapping) => ({
      updateOne: {
        filter: mapping,
        update: { $set: mapping },
        upsert: true,
      },
    })),
  );

  return mappings.length;
}

/**
 * Migrate legacy permissions that were stored directly on permissions.roleId.
 * Legacy records are kept untouched to make rollback possible.
 */
async function migrateLegacyRolePermissions() {
  const legacyPermissions = await PermissionModel.find({
    roleId: { $exists: true },
    allowed: true,
  }).lean<
    {
      roleId: Types.ObjectId;
      action: string;
      resource: string;
    }[]
  >();

  if (!legacyPermissions.length) return 0;

  const keys = [
    ...new Set(
      legacyPermissions.map(
        (permission) => `${permission.action}:${permission.resource}`,
      ),
    ),
  ];
  const permissionDocs = await PermissionModel.find({
    key: { $in: keys },
  }).lean<{ _id: Types.ObjectId; key: string }[]>();
  const permissionIdByKey = new Map(
    permissionDocs.map((permission) => [permission.key, permission._id]),
  );

  const mappings = legacyPermissions
    .map((permission) => ({
      roleId: permission.roleId,
      permissionId: permissionIdByKey.get(
        `${permission.action}:${permission.resource}`,
      ),
    }))
    .filter(
      (
        mapping,
      ): mapping is { roleId: Types.ObjectId; permissionId: Types.ObjectId } =>
        Boolean(mapping.permissionId),
    );

  if (!mappings.length) return 0;

  await RolePermissionModel.bulkWrite(
    mappings.map((mapping) => ({
      updateOne: {
        filter: mapping,
        update: { $set: mapping },
        upsert: true,
      },
    })),
  );

  return mappings.length;
}

/**
 * Assign roles to existing users only when they do not have any userroles yet.
 * Legacy admin users keep their old admin/law roles when admins collection exists.
 */
async function seedMissingUserRoles(roles: Record<SystemRoleName, RoleRecord>) {
  const users = await UserModel.find({})
    .select('_id username email legacyAdminId')
    .lean<UserRecord[]>();

  if (!users.length) return 0;

  const userIdsWithRole = new Set(
    (await UserRoleModel.distinct('userId')).map((userId) => userId.toString()),
  );
  const usersWithoutRole = users.filter(
    (user) => !userIdsWithRole.has(user._id.toString()),
  );

  if (!usersWithoutRole.length) return 0;

  const legacyAdminIds = usersWithoutRole
    .map((user) => user.legacyAdminId)
    .filter((legacyAdminId): legacyAdminId is string =>
      Boolean(legacyAdminId && Types.ObjectId.isValid(legacyAdminId)),
    );
  const legacyAdmins = await AdminModel.find({
    _id: { $in: legacyAdminIds },
  }).lean<AdminRecord[]>();
  const adminById = new Map(
    legacyAdmins.map((admin) => [admin._id.toString(), admin]),
  );

  const mappings = usersWithoutRole.flatMap((user) => {
    const legacyAdmin = user.legacyAdminId
      ? adminById.get(user.legacyAdminId)
      : undefined;
    const roleNames = legacyAdmin
      ? normalizeAdminRoles(legacyAdmin.roles)
      : getFallbackRoleNames(user);

    return roleNames.map((roleName) => ({
      userId: user._id,
      roleId: roles[roleName]._id,
    }));
  });

  if (!mappings.length) return 0;

  await UserRoleModel.bulkWrite(
    mappings.map((mapping) => ({
      updateOne: {
        filter: mapping,
        update: { $set: mapping },
        upsert: true,
      },
    })),
  );

  return mappings.length;
}

// --- Main ------------------------------------------------------------------

async function main() {
  const mongoUrl = process.env.MONGODB_URL || process.env.DATABASE_URL;
  if (!mongoUrl) {
    throw new Error('MONGODB_URL or DATABASE_URL is required.');
  }

  await mongoose.connect(mongoUrl);

  await syncPermissionRegistry();
  const roles = await ensureSystemRoles();
  const migratedMappings = await migrateLegacyRolePermissions();
  const seededRolePermissions = await seedDefaultRolePermissions(roles);
  const seededUserRoles = await seedMissingUserRoles(roles);

  console.log(`Access permissions synced: ${PERMISSION_REGISTRY.length}`);
  console.log(`Legacy role-permission mappings migrated: ${migratedMappings}`);
  console.log(
    `Default role-permission mappings seeded: ${seededRolePermissions}`,
  );
  console.log(`Missing userroles seeded: ${seededUserRoles}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('Access seed failed:', error);
  await mongoose.disconnect();
  process.exit(1);
});
