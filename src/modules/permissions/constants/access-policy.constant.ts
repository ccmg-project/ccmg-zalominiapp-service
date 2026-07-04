export const RESTRICTED_USER_ROLE_NAME = 'user';

export const USER_FORBIDDEN_PERMISSION_RESOURCES = [
  'admin-exam-histories',
  'approval',
  'permissions',
  'question-bank',
  'roles',
] as const;

export const USER_FORBIDDEN_PERMISSION_KEYS = [
  'read:admin-exam-histories',
  'read:approval',
  'read:question-bank',
  'update:approval',
  'create:ranking',
  'update:ranking',
  'delete:ranking',
  'read:ranking-config',
  'update:ranking-config',
  'read:users',
  'update:custom-exams',
  'delete:custom-exams',
] as const;

export function isForbiddenForUserRole(permission: {
  key: string;
  resource: string;
}): boolean {
  return (
    USER_FORBIDDEN_PERMISSION_RESOURCES.includes(permission.resource as any) ||
    USER_FORBIDDEN_PERMISSION_KEYS.includes(permission.key as any)
  );
}
