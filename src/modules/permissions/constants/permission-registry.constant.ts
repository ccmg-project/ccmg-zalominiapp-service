export type PermissionDefinition = {
  key: string;
  action: string;
  resource: string;
  group: string;
  description: string;
};

const CRUD_ACTIONS = ['create', 'read', 'update', 'delete'] as const;

const CRUD_RESOURCES = [
  'announcements',
  'banners',
  'bookmarks',
  'course-builder',
  'courses',
  'custom-exams',
  'dictionaries',
  'essays',
  'exams',
  'lessons',
  'permissions',
  'questions',
  'ranking',
  'registration',
  'roles',
  'storage',
  'topics',
  'users',
  'video-ads',
  'wrong-questions',
] as const;

const SPECIAL_PERMISSIONS = [
  ['read', 'question-bank', 'questions'],
  ['read', 'admin-exam-histories', 'exams'],
  ['read', 'approval', 'approval'],
  ['update', 'approval', 'approval'],
  ['read', 'ranking-config', 'ranking'],
  ['update', 'ranking-config', 'ranking'],
] as const;

function buildPermission(
  action: string,
  resource: string,
  group = resource,
): PermissionDefinition {
  return {
    key: `${action}:${resource}`,
    action,
    resource,
    group,
    description: `${action} ${resource}`,
  };
}

export const PERMISSION_REGISTRY: PermissionDefinition[] = [
  ...CRUD_RESOURCES.flatMap((resource) =>
    CRUD_ACTIONS.map((action) => buildPermission(action, resource)),
  ),
  ...SPECIAL_PERMISSIONS.map(([action, resource, group]) =>
    buildPermission(action, resource, group),
  ),
];

export const PERMISSION_KEYS = PERMISSION_REGISTRY.map(
  (permission) => permission.key,
);

export const PermissionKey = Object.freeze(
  PERMISSION_KEYS.reduce(
    (acc, key) => {
      acc[key.toUpperCase().replace(/[^A-Z0-9]+/g, '_')] = key;
      return acc;
    },
    {} as Record<string, string>,
  ),
);

export function isKnownPermissionKey(key: string): boolean {
  return PERMISSION_KEYS.includes(key);
}
