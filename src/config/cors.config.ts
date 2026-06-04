import { registerAs } from '@nestjs/config';
import { parseCsv } from './env.util';

const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://localhost:5173',
  'https://*.ngrok-free.dev',
  'https://*.ngrok.io',
  'https://h5.zdn.vn',
  'https://app-ccmg-zalo.netlify.app',
  'http://localhost:8001'
];

const DEFAULT_ALLOWED_HEADERS = [
  'Content-Type',
  'Accept',
  'Authorization',
  'X-Requested-With',
  'ngrok-skip-browser-warning',
  'zalo-access-token',
];

export default registerAs('cors', () => ({
  allowedOrigins: parseCsv(
    process.env.ALLOWED_ORIGINS,
    DEFAULT_ALLOWED_ORIGINS,
  ),
  allowedMethods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
  allowedHeaders: parseCsv(
    process.env.ALLOWED_HEADERS,
    DEFAULT_ALLOWED_HEADERS,
  ),
  exposedHeaders: parseCsv(process.env.EXPOSED_HEADERS, ['Authorization']),
  credentials: true,
}));
