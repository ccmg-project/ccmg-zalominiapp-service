import mongoose, { Schema, model, Types } from 'mongoose';
import * as dotenv from 'dotenv';
import { PERMISSION_REGISTRY } from '../src/modules/permissions/constants/permission-registry.constant';

dotenv.config();

const PermissionSchema = new Schema(
  {
    key: { type: String, unique: true, sparse: true },
    roleId: { type: Schema.Types.ObjectId, ref: 'Role' },
    action: { type: String, required: true },
    resource: { type: String, required: true },
    allowed: { type: Boolean, default: true },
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
    permissionId: { type: Schema.Types.ObjectId, ref: 'Permission', required: true },
  },
  { timestamps: true },
);
RolePermissionSchema.index({ roleId: 1, permissionId: 1 }, { unique: true });

const PermissionModel = model('Permission', PermissionSchema);
const RoleModel = model('Role', RoleSchema);
const RolePermissionModel = model('RolePermission', RolePermissionSchema);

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

async function markSystemRoles() {
  await RoleModel.updateMany(
    { name: { $in: ['admin', 'law', 'user'] } },
    { $set: { isSystem: true, isActive: true } },
  );
  await RoleModel.updateMany(
    { isActive: { $exists: false } },
    { $set: { isActive: true } },
  );
}

async function migrateLegacyRolePermissions() {
  const legacyPermissions = await PermissionModel.find({
    roleId: { $exists: true },
    allowed: true,
  }).lean<{
    roleId: Types.ObjectId;
    action: string;
    resource: string;
  }[]>();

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
      (mapping): mapping is { roleId: Types.ObjectId; permissionId: Types.ObjectId } =>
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

async function main() {
  const mongoUrl = process.env.MONGODB_URL || process.env.DATABASE_URL;
  if (!mongoUrl) {
    throw new Error('MONGODB_URL or DATABASE_URL is required.');
  }

  await mongoose.connect(mongoUrl);
  await syncPermissionRegistry();
  await markSystemRoles();
  const migratedMappings = await migrateLegacyRolePermissions();

  console.log(`RBAC registry synced: ${PERMISSION_REGISTRY.length}`);
  console.log(`Legacy role-permission mappings migrated: ${migratedMappings}`);

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error('RBAC migration failed:', error);
  await mongoose.disconnect();
  process.exit(1);
});
