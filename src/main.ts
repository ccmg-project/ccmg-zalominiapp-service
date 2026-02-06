import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common'; // Thêm Logger của Nest để log đẹp hơn

async function bootstrap() {
  const logger = new Logger('Bootstrap'); // Khởi tạo Logger
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: true, // Cho phép tất cả các nguồn
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: '*', // Cho phép tất cả headers (quan trọng để fix Failed to fetch)
    credentials: true,
  });

  const port = process.env.PORT ?? 8001;
  await app.listen(port, '0.0.0.0');

  // Thêm đoạn log này:
  logger.log(`🚀 Server is running on: http://localhost:${port}`);
  logger.log(`📡 CORS enabled for: https://h5.zdn.vn`);
}
bootstrap();