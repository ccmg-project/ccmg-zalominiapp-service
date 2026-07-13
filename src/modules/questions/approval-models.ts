import { QUESTION_MODEL_NAME } from './interfaces/question-model.constants';
import { QuestionSchema } from './schemas/question.schema';

export const QUESTION_APPROVAL_MODELS = [
  { name: QUESTION_MODEL_NAME, schema: QuestionSchema },
];
