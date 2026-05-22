import {
  Controller,
  Post,
  Body,
  Inject,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { STORAGE_SERVICE, type IStorageService } from './storage.interface';
import { Permissions } from '../../permissions/decorators/permission.decorator';

/**
 * DTO nhận từ Client khi yêu cầu presigned upload URL
 */
class PresignUploadDto {
  contentType?: string;
  fileName?: string;
}

/**
 * Controller xử lý các yêu cầu liên quan đến lưu trữ file
 * Endpoint chính: Tạo presigned URL để Client upload ảnh thẳng lên S3
 * mà không cần giữ AWS credentials ở Frontend
 */
@ApiTags('storage')
@ApiBearerAuth()
@Controller('v1')
export class StorageController {
  constructor(
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo presigned URL để Client upload file lên S3
   * Client sẽ dùng URL này để PUT file trực tiếp, không qua server
   */
  @UseGuards(JwtAuthGuard)
  @Post('storage/presign-upload')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:storage')
  @ApiOperation({ summary: 'Tạo presigned URL để upload ảnh lên S3' })
  async getPresignedUploadUrl(@Body() body: PresignUploadDto) {
    const contentType = body.contentType || 'image/png';
    const extension = contentType.split('/')[1] || 'png';

    // Tự tạo tên file ngẫu nhiên nếu client không gửi lên
    const fileName =
      body.fileName ||
      `achivement-images/${Date.now()}_${Math.random().toString(36).substring(7)}.${extension}`;

    const result = await this.storageService.generatePresignedUploadUrl(
      fileName,
      contentType,
      300, // 5 phút
    );

    return result;
  }
}
