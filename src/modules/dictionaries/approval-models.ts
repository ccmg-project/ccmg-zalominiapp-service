import { DICTIONARY_MODEL_NAME } from './interfaces/dictionary.constants';
import { DictionarySchema } from './schemas/dictionary.schema';

export const DICTIONARY_APPROVAL_MODELS = [
  { name: DICTIONARY_MODEL_NAME, schema: DictionarySchema },
];
