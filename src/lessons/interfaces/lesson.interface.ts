import { Types } from 'mongoose';

export interface LessonDto {
  _id: Types.ObjectId;
  topicId: Types.ObjectId;
  name: string;
  content: string;
  videoUrl: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface LessonListResponse {
  data: LessonDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  appliedFilters: Record<string, unknown>;
}
