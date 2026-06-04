import { DynamicModule, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { WinstonModule } from 'nest-winston';
import * as winston from 'winston';
import LokiTransport from 'winston-loki';

@Module({})
export class LoggerModule {
  static forRoot(): DynamicModule {
    return {
      module: LoggerModule,
      imports: [
        WinstonModule.forRootAsync({
          imports: [ConfigModule],
          useFactory: (configService: ConfigService) => {
            // Lấy cấu hình logger từ namespace chung để tránh đọc env rải rác.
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

            // Console transport phục vụ log local và log container.
            const transports: winston.transport[] = [
              new winston.transports.Console({
                level: logLevel,
                format: isProduction
                  ? winston.format.combine(
                      winston.format.timestamp(),
                      winston.format.json(),
                    )
                  : winston.format.combine(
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

            // Loki transport chỉ được thêm khi có host hợp lệ.
            if (lokiHost) {
              transports.push(
                new LokiTransport({
                  host: lokiHost,
                  labels: {
                    app: appName,
                    env: nodeEnv,
                  },
                  json: true,
                  batching: true,
                  interval: 5,
                  replaceTimestamp: true,
                  onConnectionError: (error: Error) => {
                    console.error('Lỗi kết nối Loki:', error.message);
                  },
                }),
              );
            }

            // Trả về cấu hình Winston thống nhất cho toàn bộ ứng dụng.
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
