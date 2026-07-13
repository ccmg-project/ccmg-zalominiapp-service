import { ESSAY_MODEL_NAME } from './interfaces/essay.constants';
import { EssaySchema } from './schemas/essay.schema';

export const ESSAY_APPROVAL_MODELS = [
  { name: ESSAY_MODEL_NAME, schema: EssaySchema },
];
