import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export const LESSON_SORT_FIELDS = [
  'order',
  'createdAt',
  'updatedAt',
  'lessonName',
] as const;
export type LessonSortField = (typeof LESSON_SORT_FIELDS)[number];

export class LessonQueryRequestDto extends PaginationQueryDto {}
