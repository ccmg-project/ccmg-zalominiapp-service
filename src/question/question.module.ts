import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { JwtModule } from '@nestjs/jwt'; // Thêm dòng này
import { ConfigModule } from '@nestjs/config'; // Thêm dòng này
import { QuestionRepository } from './repositories/question.repository';
import { Question, QuestionSchema } from './schemas/question.schema';
import { QuestionController } from './question.controller';
import { QuestionService } from './services/question.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Question.name, schema: QuestionSchema },
    ]),
    JwtModule.register({}), // Cung cấp JwtService cho module này
    ConfigModule, // Cung cấp ConfigService cho module này
  ],
  controllers: [QuestionController],
  providers: [QuestionRepository, QuestionService],
  exports: [QuestionRepository, QuestionService],
})
export class QuestionModule {}
