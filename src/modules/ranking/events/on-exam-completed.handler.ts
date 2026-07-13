import { Injectable, OnModuleInit } from '@nestjs/common';

import { DomainEventHandler, EventHandlerRegistry } from 'src/common/events';
import {
  EXAM_COMPLETED_EVENT,
  ExamCompletedEvent,
} from 'src/modules/exams/public-api';
import { RankingEventType } from '../interfaces/ranking.interface';
import { RankingService } from '../services/ranking.service';

@Injectable()
export class OnExamCompletedHandler
  implements OnModuleInit, DomainEventHandler<ExamCompletedEvent>
{
  readonly id = 'ranking.onExamCompleted';
  readonly type = EXAM_COMPLETED_EVENT;

  constructor(
    private readonly registry: EventHandlerRegistry,
    private readonly rankingService: RankingService,
  ) {}

  onModuleInit(): void {
    this.registry.register(this);
  }

  async handle(event: ExamCompletedEvent): Promise<void> {
    // The history id makes ranking award idempotent across event redelivery.
    await this.rankingService.awardPoints({
      userId: event.payload.userId,
      eventType: RankingEventType.MOCK_EXAM_SUBMIT,
      sourceId: event.payload.historyId,
      idempotencyKey: `exam_submit:${event.payload.historyId}`,
      metadata: {
        examId: event.payload.examId,
        score: event.payload.score,
        correctQuestions: event.payload.correctQuestions,
        totalQuestions: event.payload.totalQuestions,
        isPassed: event.payload.isPassed,
      },
      occurredAt: event.occurredAt,
    });

    if (
      event.payload.examType === 'custom' &&
      event.payload.correctQuestions > 0
    ) {
      await this.rankingService.awardPoints({
        userId: event.payload.userId,
        eventType: RankingEventType.CORRECT_QUESTION,
        sourceId: event.payload.historyId,
        idempotencyKey: `custom_exam_correct_questions:${event.payload.historyId}`,
        metadata: {
          examId: event.payload.examId,
          historyId: event.payload.historyId,
          type: event.payload.examType,
          correctCount: event.payload.correctQuestions,
          totalQuestions: event.payload.totalQuestions,
        },
        occurredAt: event.occurredAt,
      });
    }
  }
}
