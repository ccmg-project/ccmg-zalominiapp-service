import { Types } from 'mongoose';

export interface EvaluatedExamAnswer {
  questionId: Types.ObjectId;
  chosenOption: string;
  isCorrect: boolean;
  displayOrder: string[];
  questionSnapshot: {
    content: string;
    audioKey?: string;
    options: Array<{
      key: string;
      text: string;
      isCorrect: boolean;
      audioKey?: string;
    }>;
    explanation?: string;
  };
  questionStatus: string;
}

export interface ExamScoringResult {
  score: number;
  correctCount: number;
  totalQuestions: number;
  isPassed: boolean;
  evaluatedAnswers: EvaluatedExamAnswer[];
  targetQuestionIds: Types.ObjectId[];
  targetQuestionIdSet: Set<string>;
}

