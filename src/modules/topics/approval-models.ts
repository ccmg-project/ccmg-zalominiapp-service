import { TOPIC_MODEL_NAME } from './interfaces/topic.constants';
import { TopicSchema } from './schemas/topic.schema';

export const TOPIC_APPROVAL_MODELS = [
  { name: TOPIC_MODEL_NAME, schema: TopicSchema },
];
