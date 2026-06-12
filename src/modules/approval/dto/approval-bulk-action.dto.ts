import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import {
  ApprovalBulkMode,
  ChangeModule,
  ChangeOperation,
  ChangeStatus,
} from '../constants/approval.constants';

export class ApprovalBulkFilterDto {
  @ApiPropertyOptional({
    enum: [ChangeStatus.PENDING, ChangeStatus.FAILED],
    description: 'Trạng thái request được phép duyệt hàng loạt.',
  })
  @IsOptional()
  @IsEnum(ChangeStatus)
  status?: ChangeStatus;

  @ApiPropertyOptional({ enum: ChangeModule })
  @IsOptional()
  @IsEnum(ChangeModule)
  module?: ChangeModule;

  @ApiPropertyOptional({ enum: ChangeOperation })
  @IsOptional()
  @IsEnum(ChangeOperation)
  operation?: ChangeOperation;

  @ApiPropertyOptional({
    description: 'Từ khóa tìm theo requestId, nhãn hoặc người tạo.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({
    description: 'Mã lô import dùng khi cần duyệt request theo batch.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  batchId?: string;
}

export class ApprovalBulkActionDto {
  @ApiPropertyOptional({
    enum: ApprovalBulkMode,
    default: ApprovalBulkMode.STRICT,
    description:
      'strict dừng ở lỗi đầu tiên, continue_on_error tiếp tục xử lý request còn lại.',
  })
  @IsOptional()
  @IsEnum(ApprovalBulkMode)
  mode?: ApprovalBulkMode;

  @ApiPropertyOptional({ type: ApprovalBulkFilterDto })
  @IsOptional()
  filter?: ApprovalBulkFilterDto;

  @ApiPropertyOptional({
    description: 'Ghi chú áp dụng cho các request được duyệt hàng loạt.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNote?: string;
}
