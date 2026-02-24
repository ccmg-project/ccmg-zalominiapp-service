export interface ExamHistoryDetailResponse {
    _id: string;
    score: number;
    totalQuestions: number;
    correctQuestions: number;
    details: {
        questionId: string;
        content: string;
        options: Array<{
            key: string;
            text: string;
            isCorrect: boolean;
        }>;
        explanation: string;
        chosenOption: string;
        isCorrect: boolean;
    }[];
}