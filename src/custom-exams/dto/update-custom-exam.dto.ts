import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { ExamStatus } from '../../exams/schemas/exam.schema';

export class UpdateCustomExamDto {
  @ApiPropertyOptional({
    example: 'Đề thi tự luyện Chuyên Môn Cập Nhật',
    description: 'Tên đề thi tùy chỉnh cập nhật',
  })
  @IsOptional()
  @IsString()
  name?: string;

  @ApiPropertyOptional({
    example: 60,
    description: 'Thời gian làm bài cập nhật (phút)',
    minimum: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  time?: number;

  @ApiPropertyOptional({
    enum: ExamStatus,
    example: ExamStatus.ACTIVE,
    description: 'Trạng thái đề thi',
  })
  @IsOptional()
  @IsEnum(ExamStatus)
  status?: ExamStatus;
}
