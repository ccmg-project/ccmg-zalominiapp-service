const moduleNames = [
  'admin-auth',
  'announcements',
  'approval',
  'auth',
  'banners',
  'bookmarks',
  'course-builder',
  'courses',
  'custom-exams',
  'dictionaries',
  'essays',
  'exams',
  'lessons',
  'notifications',
  'permissions',
  'questions',
  'ranking',
  'registration',
  'roles',
  'topics',
  'tts-abbreviations',
  'user-roles',
  'users',
  'video-ads',
  'wrong-questions',
];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Keep rules blocking by default; legacy violations are explicitly waived in
// .dependency-cruiser-known-violations.json so only new violations fail.
const boundarySeverity = 'error';

module.exports = {
  forbidden: moduleNames.map((moduleName) => ({
    name: `no-cross-module-internals-from-${moduleName}`,
    severity: boundarySeverity,
    comment:
      'Modules may import another module only via that module public-api.ts; common/* is shared platform code.',
    from: {
      path: `^src/modules/${escapeRegex(moduleName)}/`,
    },
    to: {
      path: `^src/modules/(?!${escapeRegex(moduleName)}/)[^/]+/(?!public-api\\.ts$)`,
    },
  })).concat([
    ...moduleNames.map((moduleName) => ({
      name: `no-foreign-schema-imports-from-${moduleName}`,
      severity: boundarySeverity,
      comment:
        'Schemas are owned by their module. Foreign access must go through the owner public API or a domain event.',
      from: {
        path: `^src/modules/${escapeRegex(moduleName)}/`,
      },
      to: {
        path: `^src/modules/(?!${escapeRegex(moduleName)}/)[^/]+/schemas/.*\\.schema\\.ts$`,
      },
    })),
  ]),
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    // Include type-only / unused TS imports so foreign schema couplings cannot hide.
    tsPreCompilationDeps: true,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
    enhancedResolveOptions: {
      extensions: ['.ts', '.js', '.json'],
    },
  },
};
