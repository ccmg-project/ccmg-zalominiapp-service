import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEnum,
  IsBoolean,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Difficulty } from '../../schemas/flashcard-set.schema';

export class CreateFlashcardSetRequestDto {
  @ApiProperty({ description: 'Tên bộ thẻ', example: 'IELTS Vocabulary' })
  @IsString({ message: 'Tên bộ thẻ phải là chuỗi' })
  @IsNotEmpty({ message: 'Tên bộ thẻ không được để trống' })
  title: string;

  @ApiPropertyOptional({
    description: 'Mô tả ngắn',
    example: 'Từ vựng IELTS band 7+',
  })
  @IsOptional()
  @IsString({ message: 'Mô tả phải là chuỗi' })
  subtitle?: string;

  @ApiPropertyOptional({
    description: 'Độ khó',
    enum: Difficulty,
    example: Difficulty.MEDIUM,
  })
  @IsOptional()
  @IsEnum(Difficulty, { message: 'Độ khó phải là: easy, medium, hard' })
  difficulty?: Difficulty;

  @ApiPropertyOptional({ description: 'Công khai hay không', example: false })
  @IsOptional()
  @IsBoolean({ message: 'isPublic phải là boolean' })
  isPublic?: boolean;
}
