import { randomUUID } from 'crypto';
import { extname } from 'path';
import type { Request } from 'express';
import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { IsOptional, IsString, Matches } from 'class-validator';
import { ApiResponse } from '../../common/response/api-response';
import { Permissions } from '../../modules/permissions/decorators/permission.decorator';
import { STORAGE_SERVICE, type IStorageService } from './storage.interface';
import {
  ConfiguredFileInterceptor,
  ConfiguredUploadValidationPipe,
} from './configured-upload.util';

const DEFAULT_EDITOR_IMAGE_MAX_SIZE = 20 * 1024 * 1024;
const EDITOR_IMAGE_MAX_SIZE_CONFIG = 'storage.uploadLimits.editorImageMaxSize';
const ACCEPTED_EDITOR_IMAGE_TYPES = /^image\/(jpeg|png|webp|gif)$/;
const EDITOR_IMAGE_TYPE_MESSAGE =
  'Chỉ chấp nhận ảnh định dạng jpeg, png, webp hoặc gif.';
const IMAGE_EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

class PresignUploadDto {
  @IsOptional()
  @IsString()
  @Matches(/^image\/(jpeg|png|webp|gif)$/, {
    message: 'Chỉ chấp nhận định dạng ảnh: jpeg, png, webp, gif.',
  })
  contentType?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-zA-Z0-9._-]+\.[a-zA-Z0-9]{2,8}$/, {
    message: 'Tên file không hợp lệ.',
  })
  fileName?: string;
}

@ApiTags('Storage')
@ApiBearerAuth()
@Controller('v1')
export class StorageController {
  constructor(
    @Inject(STORAGE_SERVICE)
    private readonly storageService: IStorageService,
  ) {}

  /**
   * Tạo presigned URL để client upload file trực tiếp lên S3.
   */
  @Post('storage/presign-upload')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:storage')
  @ApiOperation({ summary: 'Tạo presigned URL để upload ảnh lên S3' })
  @ApiOkResponse({
    description: 'Tạo URL ký thành công',
    schema: {
      example: {
        statusCode: 200,
        success: true,
        data: {
          presignedPutUrl: 'https://s3.amazonaws.com/bucket/key?...',
          key: 'achievement-images/image.png',
          presignedGetUrl: 'https://s3.amazonaws.com/bucket/key?...',
        },
        message: 'Tạo URL upload thành công',
        timestamp: '2026-05-22T08:00:00.000Z',
        path: '/v1/storage/presign-upload',
      },
    },
  })
  @ApiUnauthorizedResponse({ description: 'Không có quyền truy cập' })
  async getPresignedUploadUrl(
    @Req() request: Request,
    @Body() body: PresignUploadDto,
  ) {
    const contentType = body.contentType || 'image/png';
    const key = this.buildPresignedUploadKey(contentType, body.fileName);
    const result = await this.storageService.generatePresignedUploadUrl(
      key,
      contentType,
    );

    return ApiResponse.success(
      result,
      'Tạo URL upload thành công',
      HttpStatus.OK,
      request.url,
    );
  }

  /**
   * Upload ảnh editor qua backend để các màn admin dùng chung một endpoint media.
   */
  @Post('admin/upload/image')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:storage')
  @UseInterceptors(
    ConfiguredFileInterceptor(
      'image',
      EDITOR_IMAGE_MAX_SIZE_CONFIG,
      DEFAULT_EDITOR_IMAGE_MAX_SIZE,
    ),
  )
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload ảnh tĩnh cho editor admin' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['image'],
      properties: {
        image: {
          type: 'string',
          format: 'binary',
          description: 'File ảnh jpeg, png, webp hoặc gif.',
        },
      },
    },
  })
  async uploadEditorImage(
    @Req() request: Request,
    @UploadedFile(
      ConfiguredUploadValidationPipe({
        fileIsRequired: true,
        maxSizeConfigPath: EDITOR_IMAGE_MAX_SIZE_CONFIG,
        fallbackMaxSize: DEFAULT_EDITOR_IMAGE_MAX_SIZE,
        fileType: ACCEPTED_EDITOR_IMAGE_TYPES,
        fileTypeMessage: EDITOR_IMAGE_TYPE_MESSAGE,
      }),
    )
    file: Express.Multer.File,
  ) {
    const key = this.buildUploadedFileKey('editor-images', 'img', file);
    const url = await this.storageService.uploadFile(
      file.buffer,
      key,
      file.mimetype,
    );

    return ApiResponse.success(
      { url, key },
      'Upload ảnh editor thành công',
      HttpStatus.OK,
      request.url,
    );
  }

  /**
   * Tạo key cho presigned upload, ưu tiên tên file client gửi lên khi hợp lệ.
   */
  private buildPresignedUploadKey(
    contentType: string,
    fileName?: string,
  ): string {
    if (fileName) return `achievement-images/${fileName}`;

    const extension = IMAGE_EXTENSION_BY_MIME_TYPE[contentType] || '.png';
    return `achievement-images/${randomUUID()}${extension}`;
  }

  /**
   * Tạo key upload có UUID để tránh trùng tên file giữa các lần upload.
   */
  private buildUploadedFileKey(
    folder: string,
    baseName: string,
    file: Express.Multer.File,
  ): string {
    const extension = this.resolveFileExtension(file);
    return `${folder}/${baseName}_${randomUUID()}${extension}`;
  }

  /**
   * Ưu tiên extension theo MIME type để tránh dùng đuôi file giả từ client.
   */
  private resolveFileExtension(file: Express.Multer.File): string {
    const extensionFromMime = IMAGE_EXTENSION_BY_MIME_TYPE[file.mimetype];
    if (extensionFromMime) return extensionFromMime;

    const extension = extname(file.originalname || '').toLowerCase();
    return extension && extension.length <= 8 ? extension : '.png';
  }
}
