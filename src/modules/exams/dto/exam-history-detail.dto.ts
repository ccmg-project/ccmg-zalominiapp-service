export interface ExamHistoryDetailResponse {
  _id: string;
  score: number;
  totalQuestions: number;
  correctQuestions: number;
  details: {
    questionId: string;
    content: string;
    audioKey?: string;
    audioPresignedUrl?: string;
    options: Array<{
      key: string;
      text: string;
      isCorrect: boolean;
      audioKey?: string;
      audioPresignedUrl?: string;
    }>;
    explanation: string;
    chosenOption: string;
    isCorrect: boolean;
    questionStatus: string;
  }[];
  examStatus: string;
}

