import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { Logger } from '@nestjs/common'; // Thêm Logger của Nest để log đẹp hơn

async function bootstrap() {
  const logger = new Logger('Bootstrap'); // Khởi tạo Logger
  const app = await NestFactory.create(AppModule);

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps or curl requests)
      if (!origin) return callback(null, true);
      // Allow any origin
      callback(null, true);
    },
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    allowedHeaders: 'Content-Type, Accept, Authorization, X-Requested-With', // Explicitly list headers
    credentials: true,
  });

  const port = process.env.PORT ?? 8001;
  await app.listen(port, '0.0.0.0');

  // Thêm đoạn log này:
  logger.log(`🚀 Server is running on: http://localhost:${port}`);
  logger.log(`📡 CORS enabled for: https://h5.zdn.vn`);
}
bootstrap();