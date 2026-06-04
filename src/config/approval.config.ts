import { registerAs } from '@nestjs/config';
import { parseBoolean, parseCsv } from './env.util';

const DEFAULT_APPROVAL_MODULES = [
  'question',
  'essay',
  'exam',
  'dictionary',
  'topic',
  'lesson',
  'announcement',
];

export default registerAs('approval', () => ({
  enabled: parseBoolean(process.env.APPROVAL_ENABLED, false),
  debug: parseBoolean(process.env.APPROVAL_DEBUG, false),
  modules: parseCsv(process.env.APPROVAL_MODULES, DEFAULT_APPROVAL_MODULES).map(
    (moduleName) => moduleName.toLowerCase(),
  ),
}));
