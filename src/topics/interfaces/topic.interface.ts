import { Types } from 'mongoose';

export interface TopicDto {
  _id: Types.ObjectId;
  courseId: Types.ObjectId;
  name: string;
  description: string;
  order: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TopicListResponse {
  data: TopicDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  appliedFilters: Record<string, unknown>;
}
