import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  ApprovalBulkMode,
  ChangeBatchType,
  ChangeModule,
  ImportBatchStatus,
} from '../constants/approval.constants';

export class ApprovalBatchQueryDto {
  @ApiPropertyOptional({ enum: ImportBatchStatus })
  @IsOptional()
  @IsEnum(ImportBatchStatus)
  status?: ImportBatchStatus;

  @ApiPropertyOptional({ enum: ChangeModule })
  @IsOptional()
  @IsEnum(ChangeModule)
  module?: ChangeModule;

  @ApiPropertyOptional({ enum: ChangeBatchType })
  @IsOptional()
  @IsEnum(ChangeBatchType)
  batchType?: ChangeBatchType;

  @ApiPropertyOptional({
    description:
      'Từ khóa tìm theo batchId, tên file, sheet, category hoặc người tạo.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ description: 'Trang hiện tại, bắt đầu từ 1.' })
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ description: 'Số bản ghi mỗi trang, tối đa 100.' })
  @IsOptional()
  limit?: number;
}

export class ApprovalBatchActionDto {
  @ApiPropertyOptional({
    enum: ApprovalBulkMode,
    default: ApprovalBulkMode.BEST_EFFORT,
    description:
      'strict dừng khi duyệt lỗi, best_effort/continue_on_error tiếp tục xử lý các request còn lại.',
  })
  @IsOptional()
  @IsEnum(ApprovalBulkMode)
  mode?: ApprovalBulkMode;

  @ApiPropertyOptional({
    description: 'Ghi chú áp dụng cho các request trong lô.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNote?: string;
}

export class ApprovalBatchSelectedActionDto extends ApprovalBatchActionDto {
  @ApiProperty({
    type: [String],
    description: 'Danh sách requestId cần duyệt hoặc từ chối trong lô.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  requestIds: string[];
}
