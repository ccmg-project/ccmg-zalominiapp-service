import { ExamCategory } from '../../exams/schemas/exam.schema';

export interface TopicDto {
  id: string;
  topicName: string;
  category: ExamCategory;
  description: string;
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
