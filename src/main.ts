import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create(AppModule);

  const config = new DocumentBuilder()
    .setTitle('CCMG API')
    .setDescription('The API documentation for CCMG Zalo Mini App service')
    .setVersion('1.0')
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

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
}

bootstrap();
