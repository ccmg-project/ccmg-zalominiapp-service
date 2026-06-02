import { Controller, Post, Body, Inject, UseGuards, HttpCode, HttpStatus, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../modules/auth/guards/jwt-auth.guard';
import { STORAGE_SERVICE, type IStorageService } from './storage.interface';
import { Permissions } from '../../modules/permissions/decorators/permission.decorator';
import { ApiResponse } from '../../common/response/api-response';
import { IsPublic } from '../../modules/auth/decorators/is-public.decorator';
import { IsOptional, IsString, Matches } from 'class-validator';

/**
 * DTO for requesting a presigned upload URL.
 */
class PresignUploadDto {
  @IsOptional()
  @IsString()
  @Matches(/^image\/(jpeg|png|webp)$/, {
    message: 'Chỉ chấp nhận định dạng ảnh: jpeg, png, webp',
  })
  contentType?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[\w,\s-]+\.[A-Za-z]{3,4}$/, {
    message: 'Tên file không hợp lệ',
  })
  fileName?: string;
}

/**
 * Controller handling storage related endpoints.
 */
@ApiTags('storage')
@ApiBearerAuth()
@Controller('v1')
export class StorageController {
  constructor(@Inject(STORAGE_SERVICE) private readonly storageService: IStorageService) { }

  /**
   * Generate a presigned URL so the client can upload a file directly to S3.
   */
  @IsPublic()
  @UseGuards(JwtAuthGuard)
  @Post('storage/presign-upload')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:storage')
  @ApiOperation({ summary: 'Tạo presigned URL để upload ảnh lên S3' })
  @ApiOkResponse({
    description: 'URL ký thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: {
          presignedPutUrl: 'https://s3.amazonaws.com/bucket/key?...',
          publicUrl: 'https://cdn.example.com/key',
        },
        message: 'Tạo URL thành công',
        timestamp: '2026-05-22T08:00:00.000Z',
        path: '/v1/storage/presign-upload',
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Không có quyền' })
  async getPresignedUploadUrl(@Req() req: Request, @Body() body: PresignUploadDto) {
    const contentType = body.contentType || 'image/png';
    const extension = contentType.split('/')[1] || 'png';

    // Generate a random file name if the client does not provide one
    const fileName =
      body.fileName ||
      `achivement-images/${Date.now()}_${Math.random().toString(36).substring(7)}.${extension}`;

    const result = await this.storageService.generatePresignedUploadUrl(fileName, contentType);

    return ApiResponse.success(result, 'Tạo URL thành công', HttpStatus.OK, req.url);
  }
}
