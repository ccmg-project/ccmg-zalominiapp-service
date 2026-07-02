import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { Model, Types } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { Exam } from '../src/modules/exams/schemas/exam.schema';
import { Question } from '../src/modules/questions/schemas/question.schema';
import { ExamHistory } from '../src/modules/exams/schemas/exam-history.schema';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';

describe('ExamController (e2e) - Submit Exam', () => {
  let app: INestApplication;
  let examModel: Model<Exam>;
  let questionModel: Model<Question>;
  let examHistoryModel: Model<ExamHistory>;
  let jwtService: JwtService;
  let configService: ConfigService;

  let examId: string;
  let questionId1: string;
  let questionId2: string;
  let userId: string;
  let token: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    examModel = moduleFixture.get<Model<Exam>>(getModelToken(Exam.name));
    questionModel = moduleFixture.get<Model<Question>>(
      getModelToken(Question.name),
    );
    examHistoryModel = moduleFixture.get<Model<ExamHistory>>(
      getModelToken(ExamHistory.name),
    );
    jwtService = moduleFixture.get<JwtService>(JwtService);
    configService = app.get(ConfigService);
  });

  afterAll(async () => {
    // Cleanup
    if (examId) await examModel.findByIdAndDelete(examId);
    if (questionId1) await questionModel.findByIdAndDelete(questionId1);
    if (questionId2) await questionModel.findByIdAndDelete(questionId2);
    if (userId && examId) await examHistoryModel.deleteMany({ userId, examId });

    await app.close();
  });

  it('should submit an exam and return the score', async () => {
    userId = new Types.ObjectId().toString(); // Dummy User ID

    // 1. Create Questions
    const q1: any = await questionModel.create({
      translations: {
        vi: {
          content: 'Question 1',
          answers: [
            { id: 'A', text: 'Option A' },
            { id: 'B', text: 'Option B' },
          ],
        },
      },
      category: 'CO_SO', // Enum value
      correctAnswerId: 'A',
    } as any);
    questionId1 = q1._id.toString();

    const q2: any = await questionModel.create({
      translations: {
        vi: {
          content: 'Question 2',
          answers: [
            { id: 'A', text: 'Option A' },
            { id: 'B', text: 'Option B' },
          ],
        },
      },
      category: 'CO_SO',
      correctAnswerId: 'B',
    } as any);
    questionId2 = q2._id.toString();

    // 2. Create Exam
    const exam: any = await examModel.create({
      name: 'Test Exam E2E',
      category: 'CO_SO',
      time: 60,
      questions: [
        { order: 1, questionId: q1._id },
        { order: 2, questionId: q2._id },
      ],
    } as any);
    examId = exam._id.toString();

    // 3. Generate Token
    const secret = configService.get<string>('JWT_SECRET') || 'fallback_secret';
    try {
      token = jwtService.sign({ sub: userId, zaloId: 'test-zalo-id' });
    } catch (e) {
      // Fallback
      const jwt = require('jsonwebtoken');
      token = jwt.sign({ sub: userId, zaloId: 'test-zalo-id' }, secret);
    }

    // 4. Submit Exam
    const response = await request(app.getHttpServer())
      .post('/exams/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId: examId,
        answers: [
          { questionId: questionId1, chosenOption: 'A' }, // Correct
          { questionId: questionId2, chosenOption: 'A' }, // Incorrect
        ],
      })
      .expect(201); // 201 Created

    const body = response.body;
    expect(body.score).toBe(50); // 1/2 correct = 50%
    expect(body.correctQuestions).toBe(1);
    expect(body.totalQuestions).toBe(2);
    expect(body.historyId).toBeDefined();

    // 5. Verify DB
    const history = await examHistoryModel.findById(body.historyId);
    expect(history).not.toBeNull();
    if (history) {
      expect(history.score).toBe(50);
      expect(history.answers).toHaveLength(2);
    }
  });
});
