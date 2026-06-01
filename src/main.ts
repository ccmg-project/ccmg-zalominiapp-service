import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import {
  BadRequestException,
  HttpStatus,
  Logger,
  ValidationPipe,
} from '@nestjs/common';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(WINSTON_MODULE_NEST_PROVIDER));
  const logger = new Logger('Bootstrap');

  // ── Global Validation Pipe ─────────────────────────────────────────────
  // whitelist: strip các field không có trong DTO
  // forbidNonWhitelisted: throw lỗi nếu client gửi field lạ
  // transform: tự động convert type (string → number, string → Date...)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      errorHttpStatusCode: HttpStatus.BAD_REQUEST,

      // Tùy chỉnh format lỗi validation để GlobalExceptionFilter bắt được
      exceptionFactory: (errors) => {
        const messages = errors.flatMap((err) =>
          Object.values(err.constraints ?? {}),
        );

        // Throw HttpException với mảng message
        // GlobalExceptionFilter sẽ gộp thành chuỗi

        return new BadRequestException(messages);
      },
    }),
  );

  // ── Global Exception Filter ────────────────────────────────────────────
  // Phải đăng ký SAU ValidationPipe
  app.useGlobalFilters(new GlobalExceptionFilter());

  // ── Global Response Interceptor ────────────────────────────────────────
  app.useGlobalInterceptors(new ResponseInterceptor());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  if (process.env.NODE_ENV !== 'production') {
    const config = new DocumentBuilder()
      .setTitle('My API')
      .setDescription('API description')
      .setVersion('1.0')
      .addBearerAuth() // nếu dùng JWT
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api-docs', app, document);
  }
  // Config CORS chi tiết hơn, tránh wildcard conflict với credentials
  app.enableCors({
    origin: [
      'http://localhost:3000',
      'http://localhost:5173', // Vite/React dev
      'http://127.0.0.1:5173',
      'https://localhost:5173',
      'https://*.ngrok-free.dev', // Cho ngrok free
      'https://*.ngrok.io', // Nếu dùng domain khác
      'https://h5.zdn.vn', // Như bạn log
      'https://app-ccmg-zalo.netlify.app',
      // Thêm domain production sau này
    ],
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: [
      'Content-Type',
      'Accept',
      'Authorization',
      'X-Requested-With',
      'ngrok-skip-browser-warning', // Quan trọng cho ngrok
      'zalo-access-token', // Header tùy chỉnh cho Zalo Auth
    ],    
    exposedHeaders: ['Authorization'], // Nếu cần expose header
    credentials: true,
    preflightContinue: false,
    optionsSuccessStatus: 204, // Đảm bảo OPTIONS trả 204
  });

  // Handle OPTIONS thủ công nếu cần (đôi khi giúp bypass ngrok preflight issue)
  app.use((req, res, next) => {
    if (req.method === 'OPTIONS') {
      res.header('Access-Control-Allow-Origin', req.headers.origin || '*');
      res.header(
        'Access-Control-Allow-Methods',
        'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
      );
      res.header(
        'Access-Control-Allow-Headers',
        'Content-Type, Accept, Authorization, ngrok-skip-browser-warning, zalo-access-token',
      );
      res.header('Access-Control-Allow-Credentials', 'true');
      return res.status(204).send();
    }
    next();
  });

  const port = process.env.PORT ?? 8001;

  await app.listen(port, '0.0.0.0');

  logger.log(`🚀 Server is running on: http://localhost:${port}`);
  logger.log(
    `📡 CORS enabled for origins including localhost:5173 & ngrok domains`,
  );
  logger.log(`Swagger UI: http://localhost:${port}/api-docs`);
}

bootstrap();
