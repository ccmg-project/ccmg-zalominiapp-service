import { PaginationQueryDto } from '../../../../common/dto/pagination-query.dto';

export const TOPIC_SORT_FIELDS = ['order', 'createdAt', 'name'] as const;
export type TopicSortField = (typeof TOPIC_SORT_FIELDS)[number];

export class TopicQueryRequestDto extends PaginationQueryDto { }
