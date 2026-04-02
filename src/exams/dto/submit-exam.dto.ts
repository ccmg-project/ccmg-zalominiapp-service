import { IsArray, IsDateString, IsNotEmpty, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class AnswerDto {
    @IsString()
    @IsNotEmpty()
    questionId: string;

    @IsString()
    @IsNotEmpty()
    chosenOption: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    displayOrder?: string[];
}

export class SubmitExamDto {
    @IsOptional()
    @IsString()
    examId?: string;

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AnswerDto)
    answers: AnswerDto[];

    @IsOptional()
    @IsDateString()
    startedAt?: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    questionOrder?: string[];
}
