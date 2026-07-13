import { VIDEO_AD_MODEL_NAME } from './interfaces/video-ad.enums';
import { VideoAdSchema } from './schemas/video-ad.schema';

export const VIDEO_AD_APPROVAL_MODELS = [
  { name: VIDEO_AD_MODEL_NAME, schema: VideoAdSchema },
];
