import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';
import LokiTransport from 'winston-loki';
import { getCorrelationId } from '../cls/correlation';

@Module({})
export class LoggerModule {
  static forRoot(): DynamicModule {
    return {
      module: LoggerModule,
      imports: [
        WinstonModule.forRootAsync({
          imports: [ConfigModule],
          useFactory: (configService: ConfigService) => {
            // Lấy cấu hình logger từ ConfigService để tập trung hóa việc đọc env.
            const isProduction =
              configService.get<boolean>('app.isProduction') ?? false;
            const logLevel = configService.get<string>('logger.level', 'info');
            const lokiHost = configService.get<string>('logger.lokiHost');
            const appName = configService.get<string>(
              'logger.appName',
              'ccmg-zalominiapp-service',
            );
            const nodeEnv = configService.get<string>(
              'app.nodeEnv',
              'development',
            );
            const withCorrelationId = winston.format((info) => {
              const correlationId = getCorrelationId();
              if (correlationId && !info.correlationId) {
                info.correlationId = correlationId;
              }

              return info;
            });

            // Console transport luôn được bật để log ra terminal local hoặc stdout của container.
            const transports: winston.transport[] = [
              new winston.transports.Console({
                level: logLevel,
                format: isProduction
                  ? // Production dùng JSON để log aggregator có thể parse theo field.
                    winston.format.combine(
                      withCorrelationId(),
                      winston.format.timestamp(),
                      winston.format.json(),
                    )
                  : // Development dùng format dễ đọc: có màu, context và metadata.
                    winston.format.combine(
                      withCorrelationId(),
                      winston.format.timestamp({ format: 'HH:mm:ss' }),
                      winston.format.colorize({ all: true }),
                      winston.format.printf(
                        ({ timestamp, level, message, context, ...meta }) => {
                          const ctx = context ? `[${context}]` : '';
                          const metaStr = Object.keys(meta).length
                            ? ` ${JSON.stringify(meta)}`
                            : '';

                          return `${timestamp} ${level} ${ctx} ${message}${metaStr}`;
                        },
                      ),
                    ),
              }),
            ];

            // Loki transport chỉ được thêm khi có host, giúp app chạy được cả khi chưa cấu hình Loki.
            if (lokiHost) {
              transports.push(
                new LokiTransport({
                  host: lokiHost,
                  // Labels là metadata cố định dùng để filter log trên Grafana/Loki.
                  labels: {
                    app: appName,
                    env: nodeEnv,
                  },
                  json: true,
                  // Batching gom log gửi theo lô để giảm số lần gọi đến Loki.
                  batching: true,
                  interval: 5,
                  replaceTimestamp: true,
                  onConnectionError: (error: Error) => {
                    console.error('Lỗi kết nối Loki:', error.message);
                  },
                }),
              );
            }

            // Trả về cấu hình Winston thống nhất cho toàn bộ ứng dụng NestJS.
            return {
              level: logLevel,
              transports,
            };
          },
          inject: [ConfigService],
        }),
      ],
      global: true,
    };
  }
}
