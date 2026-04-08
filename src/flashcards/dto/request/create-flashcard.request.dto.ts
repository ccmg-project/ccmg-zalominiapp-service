import { IsString, IsNotEmpty, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateFlashcardRequestDto {
  @ApiProperty({
    description: 'Câu hỏi',
    example: 'What is polymorphism?',
  })
  @IsString({ message: 'Câu hỏi phải là chuỗi' })
  @IsNotEmpty({ message: 'Câu hỏi không được để trống' })
  question: string;

  @ApiProperty({
    description: 'Câu trả lời',
    example: 'Polymorphism is the ability of objects to take many forms.',
  })
  @IsString({ message: 'Câu trả lời phải là chuỗi' })
  @IsNotEmpty({ message: 'Câu trả lời không được để trống' })
  answer: string;

  @ApiPropertyOptional({
    description: 'Gợi ý (tùy chọn)',
    example: 'Think about OOP principles',
  })
  @IsOptional()
  @IsString({ message: 'Gợi ý phải là chuỗi' })
  hint?: string;
}
