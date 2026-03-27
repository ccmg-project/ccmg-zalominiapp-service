import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';

/** Whitelisted sort fields for topics */
export const TOPIC_SORT_FIELDS = ['order', 'createdAt', 'name'] as const;
export type TopicSortField = (typeof TOPIC_SORT_FIELDS)[number];

export class TopicQueryDto extends PaginationQueryDto {}
