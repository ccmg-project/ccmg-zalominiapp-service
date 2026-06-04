// src/common/logger/logger.module.ts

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
            const isProduction =
              configService.get<string>('NODE_ENV') === 'production';
            const lokiHost = configService.get<string>(
              'LOKI_HOST',
              'http://localhost:3100',
            );
            const logLevel = configService.get<string>('LOG_LEVEL', 'info');

            const transports: winston.transport[] = [
              // ── Console Transport ──────────────────────────────────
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
                      winston.format.printf(({ timestamp, level, message, context, ...meta }) => {
                        const ctx = context ? `[${context}]` : '';
                        const metaStr = Object.keys(meta).length
                          ? ` ${JSON.stringify(meta)}`
                          : '';
                        return `${timestamp} ${level} ${ctx} ${message}${metaStr}`;
                      }),
                    ),
              }),
            ];

            // ── Loki Transport ─────────────────────────────────────
            if (lokiHost) {
              transports.push(
                new LokiTransport({
                  host: lokiHost,
                  labels: {
                    app: 'ccmg-zalominiapp-service',
                    env: configService.get<string>('NODE_ENV', 'development'),
                  },
                  json: true,
                  batching: true,
                  interval: 5,
                  replaceTimestamp: true,
                  // Chuẩn hóa stack trace nếu là mảng và định dạng sang JSON để tránh lỗi parser của Loki
                  format: winston.format.combine(
                    winston.format((info) => {
                      if (Array.isArray(info.stack)) {
                        info.stack = info.stack.filter(Boolean).join('\n');
                      }
                      return info;
                    })(),
                    winston.format.json(),
                  ),
                  onConnectionError: (err: Error) => {
                    console.error('Loki connection error:', err.message);
                  },
                }),
              );
            }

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
