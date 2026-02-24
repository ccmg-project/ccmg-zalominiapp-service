import { IsArray, IsDateString, IsNotEmpty, IsNumber, IsOptional, IsString, ValidateNested } from 'class-validator';

export class ExamHistoryResponseDto{
    @IsNotEmpty()
    @IsString()
    id: string;

    @IsNotEmpty()
    @IsString()
    examName: string;

    @IsNotEmpty()
    @IsNumber()
    score: number;
    
    @IsNotEmpty()
    @IsNumber()
    totalQuestions: number;

    @IsNotEmpty()
    @IsNumber()
    correctQuestions: number;

    @IsNotEmpty()
    @IsNumber()
    wrongQuestions: number;

    @IsNotEmpty()
    @IsDateString()
    startedAt: Date;

    @IsNotEmpty()
    @IsDateString()
    submittedAt: Date;
}

