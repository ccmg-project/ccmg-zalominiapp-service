import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ExamHistoryRepository } from './repositories/exam-history.repository';
import { ExamHistory, ExamHistorySchema } from './schemas/exam-history.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ExamHistory.name, schema: ExamHistorySchema },
    ]),
  ],
  providers: [ExamHistoryRepository],
  exports: [ExamHistoryRepository],
})
export class ExamHistoryRepositoryModule {}
