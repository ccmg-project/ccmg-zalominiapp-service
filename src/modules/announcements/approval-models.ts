import { ANNOUNCEMENT_MODEL_NAME } from './interfaces/announcement.enums';
import { AnnouncementSchema } from './schemas/announcement.schema';

export const ANNOUNCEMENT_APPROVAL_MODELS = [
  { name: ANNOUNCEMENT_MODEL_NAME, schema: AnnouncementSchema },
];
