import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './common/filters/http-exception.filter';
import { ResponseInterceptor } from './common/interceptors/response.interceptor';
import { SecuritySocketIoAdapter } from './common/security/security-socket-io.adapter';
import {
  createCorsOptions,
  createHelmetOptions,
  createValidationPipe,
} from './config/bootstrap-options';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  //app.useLogger(app.get(WINSTON_MODULE_NEST_PROVIDER));

  const logger = new Logger('Bootstrap');
  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.port') ?? 8001;
  const jsonBodyLimit = configService.get<string>('app.jsonBodyLimit') ?? '1mb';

  // Giới hạn body để giảm rủi ro payload lớn gây quá tải bộ nhớ.
  app.use(json({ limit: jsonBodyLimit }));
  app.use(urlencoded({ limit: jsonBodyLimit, extended: true }));

  // Helmet thiết lập các HTTP security headers theo môi trường chạy.
  app.use(helmet(createHelmetOptions(configService)));

  // CORS đọc từ env, hỗ trợ admin page, Zalo Mini App và domain dev.
  app.enableCors(createCorsOptions(configService));

  // WebSocket dùng cùng whitelist CORS với HTTP để tránh mở origin riêng cho socket.
  app.useWebSocketAdapter(new SecuritySocketIoAdapter(app, configService));

  // ValidationPipe chặn field ngoài DTO và tự chuyển kiểu dữ liệu cơ bản.
  app.useGlobalPipes(createValidationPipe());

  // Exception filter chuẩn hóa lỗi sau khi validation đã xử lý request.
  app.useGlobalFilters(new GlobalExceptionFilter());

  // Response interceptor thống nhất format thành công cho toàn bộ API.
  app.useGlobalInterceptors(new ResponseInterceptor());

  if (configService.get<boolean>('app.swaggerEnabled')) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('My API')
      .setDescription('API description')
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api-docs', app, document);
  }

  await app.listen(port, '0.0.0.0');

  logger.log(`Server is running on: http://localhost:${port}`);
  if (configService.get<boolean>('app.swaggerEnabled')) {
    logger.log(`Swagger UI: http://localhost:${port}/api-docs`);
  }
}

bootstrap();

import { Catch, ArgumentsHost, ExceptionFilter, HttpServer, HttpStatus } from '@nestjs/common';
import * as fs from 'fs';
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();
    const status = exception instanceof Error ? (exception as any).status || HttpStatus.INTERNAL_SERVER_ERROR : HttpStatus.INTERNAL_SERVER_ERROR;

    if (status === 500) {
      fs.appendFileSync('error_log.txt', new Date().toISOString() + ' ' + (exception instanceof Error ? exception.stack : String(exception)) + '\n');
    }

    response.status(status).json({
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
      message: exception instanceof Error ? exception.message : 'Internal server error',
    });
  }
}

