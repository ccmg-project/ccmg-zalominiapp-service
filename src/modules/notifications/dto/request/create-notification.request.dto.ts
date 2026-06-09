import {
  IsString,
  IsEnum,
  IsOptional,
  IsMongoId,
  IsObject,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NotificationType } from '../../schemas/notification.schema';

export class CreateNotificationRequestDto {
  @ApiProperty({ example: 'Nhắc nhở ôn thi', description: 'Tiêu đề thông báo' })
  @IsString()
  title: string;

  @ApiProperty({ example: 'Bạn có bài thi sắp diễn ra!', description: 'Nội dung thông báo' })
  @IsString()
  message: string;

  @ApiProperty({ enum: NotificationType, example: NotificationType.SYSTEM })
  @IsEnum(NotificationType)
  type: NotificationType;

  @ApiPropertyOptional({ example: '6651a1b2c3d4e5f6a7b8c9d0', description: 'ID người nhận (bỏ trống = broadcast)' })
  @IsOptional()
  @IsMongoId()
  recipientId?: string;

  @ApiPropertyOptional({ example: { examId: '6651a1b2c3d4e5f6a7b8c9d1' }, description: 'Dữ liệu bổ sung' })
  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}
