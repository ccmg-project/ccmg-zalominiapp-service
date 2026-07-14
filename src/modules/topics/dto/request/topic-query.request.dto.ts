import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export const TOPIC_SORT_FIELDS = [
  'createdAt',
  'updatedAt',
  'topicName',
] as const;
export type TopicSortField = (typeof TOPIC_SORT_FIELDS)[number];

export class TopicQueryRequestDto extends PaginationQueryDto {}
