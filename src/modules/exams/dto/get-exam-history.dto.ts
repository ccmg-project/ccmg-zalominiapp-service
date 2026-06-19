import { IsDateString, IsNotEmpty, IsNumber, IsString } from 'class-validator';

export class ExamHistoryResponseDto {
  @IsNotEmpty()
  @IsString()
  id: string;

  @IsNotEmpty()
  @IsString()
  examId: string;

  @IsNotEmpty()
  @IsString()
  examName: string;

  @IsString()
  type: string;

  @IsNotEmpty()
  @IsNumber()
  score: number;

  @IsNotEmpty()
  isPassed: boolean;

  @IsNotEmpty()
  @IsNumber()
  totalQuestions: number;

  @IsNotEmpty()
  @IsNumber()
  correctCount: number;

  @IsNotEmpty()
  @IsNumber()
  timeTakenSeconds: number;

  @IsNotEmpty()
  @IsDateString()
  submissionTime: Date;

  @IsString()
  examStatus: string;
}
