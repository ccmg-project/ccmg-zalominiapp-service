import { IsArray, IsMongoId, IsOptional } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class BulkCreateWrongQuestionsDto {
  @ApiProperty({
    type: [String],
    description: 'Danh sách ID của các câu hỏi sai',
  })
  @IsArray()
  @IsMongoId({ each: true })
  questionIds: string[];

  @ApiProperty({ required: false, description: 'ID của đề thi (nếu có)' })
  @IsOptional()
  @IsMongoId()
  examId?: string;
}
