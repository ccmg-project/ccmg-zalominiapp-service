import { ExamCategory } from 'src/modules/exams/public-api';

export interface LessonDto {
  id: string;
  lessonName: string;
  order: number;
  topicId: string;
  category: ExamCategory;
  description: string;
  content: string;
  imageUrl: string;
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
