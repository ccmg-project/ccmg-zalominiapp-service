import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  Injectable,
  mixin,
  NestInterceptor,
  PipeTransform,
  Type,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';

interface ConfiguredUploadOptions {
  fileIsRequired: boolean;
  maxSizeConfigPath: string;
  fallbackMaxSize: number;
  fileType: RegExp;
  fileTypeMessage: string;
}

/**
 * Lấy dung lượng upload từ ConfigService, luôn có fallback để không làm hỏng runtime khi thiếu env.
 */
function resolveMaxSize(
  configService: ConfigService,
  configPath: string,
  fallbackMaxSize: number,
): number {
  const maxSize = configService.get<number>(configPath);
  return Number.isFinite(maxSize) && Number(maxSize) > 0
    ? Number(maxSize)
    : fallbackMaxSize;
}

/**
 * Tạo FileInterceptor có giới hạn dung lượng lấy từ config.
 */
export function ConfiguredFileInterceptor(
  fieldName: string,
  maxSizeConfigPath: string,
  fallbackMaxSize: number,
): Type<NestInterceptor> {
  @Injectable()
  class UploadInterceptor implements NestInterceptor {
    private readonly interceptor: NestInterceptor;

    constructor(configService: ConfigService) {
      // Multer chặn file quá dung lượng trước khi controller xử lý để giảm rủi ro tốn bộ nhớ.
      const maxSize = resolveMaxSize(
        configService,
        maxSizeConfigPath,
        fallbackMaxSize,
      );
      const Interceptor = FileInterceptor(fieldName, {
        limits: { fileSize: maxSize },
      });
      this.interceptor = new Interceptor();
    }

    intercept(context: ExecutionContext, next: CallHandler) {
      return this.interceptor.intercept(context, next);
    }
  }

  return mixin(UploadInterceptor);
}

/**
 * Tạo pipe kiểm tra file upload theo config để thống nhất thông báo lỗi và logic validate.
 */
export function ConfiguredUploadValidationPipe(
  options: ConfiguredUploadOptions,
): Type<PipeTransform<Express.Multer.File | undefined>> {
  @Injectable()
  class UploadValidationPipe implements PipeTransform<
    Express.Multer.File | undefined
  > {
    constructor(private readonly configService: ConfigService) {}

    transform(file?: Express.Multer.File) {
      if (!file) {
        if (options.fileIsRequired) {
          throw new BadRequestException('File upload là bắt buộc.');
        }

        return file;
      }

      const maxSize = resolveMaxSize(
        this.configService,
        options.maxSizeConfigPath,
        options.fallbackMaxSize,
      );

      // Kiểm tra lại dung lượng sau Multer để bảo vệ khi interceptor bị thay đổi cấu hình.
      if (file.size > maxSize) {
        throw new BadRequestException(
          `Dung lượng file vượt quá giới hạn ${Math.floor(maxSize / 1024 / 1024)}MB.`,
        );
      }

      // Reset regex để tránh lỗi khi dùng RegExp có cờ global trong tương lai.
      options.fileType.lastIndex = 0;
      if (!options.fileType.test(file.mimetype)) {
        throw new BadRequestException(options.fileTypeMessage);
      }

      return file;
    }
  }

  return mixin(UploadValidationPipe);
}
