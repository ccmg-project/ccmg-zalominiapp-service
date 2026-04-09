import { IsArray, IsDateString, IsNotEmpty, IsNumber, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

class AnswerDto {
    @ApiProperty({ example: 'q_001', description: 'ID của câu hỏi' })
    @IsString()
    @IsNotEmpty()
    questionId: string;

    @ApiProperty({ example: 'A', description: 'Đáp án người dùng chọn' })
    @IsString()
    @IsNotEmpty()
    chosenOption: string;

    @ApiPropertyOptional({ example: ['A', 'B', 'C', 'D'], description: 'Thứ tự các lựa chọn đã hiển thị' })
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    displayOrder?: string[];
}

export class SubmitExamDto {
    @ApiProperty({ example: 8, description: 'Số câu trả lời đúng' })
    @IsNotEmpty()
    @IsNumber()
    correctCount: number;

    @ApiProperty({ example: 10, description: 'Tổng số câu hỏi' })
    @IsNotEmpty()
    @IsNumber()
    totalQuestions: number;

    @ApiProperty({ example: 1200, description: 'Thời gian làm bài tính bằng giây' })
    @IsNotEmpty()
    @IsNumber()
    timeTakenSeconds: number;

    @ApiProperty({ type: [AnswerDto], description: 'Danh sách các câu trả lời của người dùng' })
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AnswerDto)
    userAnswers: AnswerDto[];

    @ApiPropertyOptional({ example: '2024-04-06T09:20:00Z', description: 'Thời điểm nộp bài' })
    @IsOptional()
    @IsDateString()
    submittedAt?: string;

    @ApiPropertyOptional({ example: '2024-04-06T09:00:00Z', description: 'Thời điểm bắt đầu làm bài' })
    @IsOptional()
    @IsDateString()
    startedAt?: string;

    @ApiPropertyOptional({ example: ['q_001', 'q_002', 'q_003'], description: 'Thứ tự câu hỏi đã hiển thị cho user' })
    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    questionOrder?: string[];
}
