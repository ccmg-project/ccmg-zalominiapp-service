import { Permission } from './permission.enum';

export enum Role {
  USER = 'user',
  ADMIN = 'admin',
  SUPER_ADMIN = 'super_admin',
  STAFF = 'staff',
}

// Mapping roles to permissions (Enterprise common practice)
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  [Role.SUPER_ADMIN]: Object.values(Permission),
  [Role.ADMIN]: [
    Permission.COURSE_CREATE,
    Permission.COURSE_READ,
    Permission.COURSE_UPDATE,
    Permission.COURSE_DELETE,
    Permission.EXAM_CREATE,
    Permission.EXAM_READ,
    Permission.EXAM_UPDATE,
    Permission.EXAM_DELETE,
    Permission.USER_READ,
    Permission.USER_UPDATE,
    Permission.ROLE_READ,
  ],
  [Role.STAFF]: [
    Permission.COURSE_READ,
    Permission.COURSE_UPDATE,
    Permission.EXAM_READ,
    Permission.EXAM_UPDATE,
    Permission.USER_READ,
  ],
  [Role.USER]: [
    Permission.COURSE_READ,
    Permission.EXAM_READ,
  ],
};
