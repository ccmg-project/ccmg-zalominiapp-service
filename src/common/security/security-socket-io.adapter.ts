import { INestApplicationContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';
import { isOriginAllowed } from 'src/config/bootstrap-options';

export class SecuritySocketIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly configService: ConfigService,
  ) {
    super(app);
  }

  createIOServer(port: number, options?: ServerOptions) {
    const allowedOrigins =
      this.configService.get<string[]>('cors.allowedOrigins') ?? [];
    const credentials =
      this.configService.get<boolean>('cors.credentials') ?? true;

    // Giữ các option sẵn có của gateway, chỉ thay phần CORS bằng rule tập trung.
    const existingCors =
      typeof options?.cors === 'object' && !Array.isArray(options.cors)
        ? options.cors
        : {};

    // CORS của WebSocket dùng cùng whitelist với HTTP để không mở origin ngoài ý muốn.
    const serverOptions = {
      ...options,
      cors: {
        ...existingCors,
        credentials,
        origin: (origin, callback) => {
          if (!origin || isOriginAllowed(origin, allowedOrigins)) {
            callback(null, true);
            return;
          }

          callback(
            new Error('CORS không cho phép kết nối WebSocket từ origin này.'),
            false,
          );
        },
      },
    } as ServerOptions;

    return super.createIOServer(port, serverOptions);
  }
}
