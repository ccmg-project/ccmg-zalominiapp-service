export enum Permission {
  // Course Management
  COURSE_CREATE = 'courses:create',
  COURSE_READ = 'courses:read',
  COURSE_UPDATE = 'courses:update',
  COURSE_DELETE = 'courses:delete',

  // Exam Management
  EXAM_CREATE = 'exams:create',
  EXAM_READ = 'exams:read',
  EXAM_UPDATE = 'exams:update',
  EXAM_DELETE = 'exams:delete',

  // User Management
  USER_READ = 'users:read',
  USER_UPDATE = 'users:update',
  USER_DELETE = 'users:delete',

  // Role Management
  ROLE_READ = 'roles:read',
  ROLE_UPDATE = 'roles:update',
  ROLE_CREATE = 'roles:create',
  ROLE_DELETE = 'roles:delete',
}
