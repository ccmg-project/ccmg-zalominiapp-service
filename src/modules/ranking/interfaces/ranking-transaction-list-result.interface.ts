export interface RankingTransactionListResult {
  data: Array<{
    id: string;
    eventType: string;
    sourceId: string;
    requestedPoints: number;
    awardedPoints: number;
    dailyCapApplied: boolean;
    metadata: Record<string, unknown>;
    createdAt: Date;
  }>;
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  };
}
