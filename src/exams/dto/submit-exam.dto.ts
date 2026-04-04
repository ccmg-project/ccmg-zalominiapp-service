import { IsArray, IsDateString, IsNotEmpty, IsNumber, IsOptional, IsString, ValidateNested } from 'class-validator';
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
    @IsNotEmpty()
    @IsNumber()
    correctCount: number;

    @IsNotEmpty()
    @IsNumber()
    totalQuestions: number;

    @IsNotEmpty()
    @IsNumber()
    timeTakenSeconds: number;

    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => AnswerDto)
    userAnswers: AnswerDto[];

    @IsOptional()
    @IsDateString()
    submittedAt?: string;

    @IsOptional()
    @IsDateString()
    startedAt?: string;

    @IsOptional()
    @IsArray()
    @IsString({ each: true })
    questionOrder?: string[];
}
