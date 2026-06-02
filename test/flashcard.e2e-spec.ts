import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { Model, Types } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { Flashcard } from '../src/modules/flashcards/schemas/flashcard.schema';
import { FlashcardSet } from '../src/modules/flashcards/schemas/flashcard-set.schema';
import { UserFlashcardData } from '../src/modules/flashcards/schemas/user-flashcard-data.schema';

describe('FlashcardController (e2e)', () => {
  let app: INestApplication;
  let flashcardModel: Model<Flashcard>;
  let flashcardSetModel: Model<FlashcardSet>;
  let userFlashcardDataModel: Model<UserFlashcardData>;
  let jwtService: JwtService;
  let accessToken: string;

  const testUserId = new Types.ObjectId().toHexString();
  let testSetId: string;
  let testCardId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    flashcardModel = moduleFixture.get<Model<Flashcard>>(
      getModelToken(Flashcard.name),
    );
    flashcardSetModel = moduleFixture.get<Model<FlashcardSet>>(
      getModelToken(FlashcardSet.name),
    );
    userFlashcardDataModel = moduleFixture.get<Model<UserFlashcardData>>(
      getModelToken(UserFlashcardData.name),
    );
    jwtService = moduleFixture.get<JwtService>(JwtService);

    // Generate test JWT
    accessToken = jwtService.sign({ sub: testUserId, provider: 'email' });
  });

  afterAll(async () => {
    // Cleanup test data
    if (testSetId) {
      await flashcardModel.deleteMany({ setId: new Types.ObjectId(testSetId) });
      await flashcardSetModel.findByIdAndDelete(testSetId);
    }
    await userFlashcardDataModel.deleteMany({
      userId: new Types.ObjectId(testUserId),
    });
    await app.close();
  });

  // ── 1. POST /v1/flashcards/sets ─────────────────────────────────────────

  describe('POST /v1/flashcards/sets', () => {
    it('should return 401 without JWT', () => {
      return request(app.getHttpServer())
        .post('/v1/flashcards/sets')
        .send({ title: 'Test Set' })
        .expect(401);
    });

    it('should create a set successfully', async () => {
      const response = await request(app.getHttpServer())
        .post('/v1/flashcards/sets')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'IELTS Vocabulary',
          subtitle: 'Band 7+',
          difficulty: 'medium',
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('_id');
      expect(response.body.data.title).toBe('IELTS Vocabulary');
      testSetId = response.body.data._id;
    });
  });

  // ── 2. GET /v1/flashcards/sets/me ───────────────────────────────────────

  describe('GET /v1/flashcards/sets/me', () => {
    it('should return sets created by the user', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/flashcards/sets/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
      expect(response.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ── 3. GET /v1/flashcards/sets/:setId ───────────────────────────────────

  describe('GET /v1/flashcards/sets/:setId', () => {
    it('should return a set by ID', async () => {
      const response = await request(app.getHttpServer())
        .get(`/v1/flashcards/sets/${testSetId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.title).toBe('IELTS Vocabulary');
    });
  });

  // ── 4. GET /v1/flashcards?setId= ────────────────────────────────────────

  describe('GET /v1/flashcards', () => {
    it('should return 401 without JWT', () => {
      return request(app.getHttpServer())
        .get(`/v1/flashcards?setId=${testSetId}`)
        .expect(401);
    });

    it('should return 400 when setId is missing', () => {
      return request(app.getHttpServer())
        .get('/v1/flashcards')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(400);
    });

    it('should return cards for a valid setId', async () => {
      const response = await request(app.getHttpServer())
        .get(`/v1/flashcards?setId=${testSetId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  // ── 5. POST /v1/flashcards/:setId/cards ─────────────────────────────────

  describe('POST /v1/flashcards/:setId/cards', () => {
    it('should return 401 without JWT', () => {
      return request(app.getHttpServer())
        .post(`/v1/flashcards/${testSetId}/cards`)
        .send({ question: 'Q', answer: 'A' })
        .expect(401);
    });

    it('should return 400 when question is missing', () => {
      return request(app.getHttpServer())
        .post(`/v1/flashcards/${testSetId}/cards`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ answer: 'A' })
        .expect(400);
    });

    it('should create a card successfully', async () => {
      const response = await request(app.getHttpServer())
        .post(`/v1/flashcards/${testSetId}/cards`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          question: 'What is NestJS?',
          answer: 'A Node.js framework',
          hint: 'Think TypeScript',
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty('_id');
      expect(response.body.data.question).toBe('What is NestJS?');
      testCardId = response.body.data._id;
    });

    it('should return 400 for invalid setId format', () => {
      return request(app.getHttpServer())
        .post('/v1/flashcards/invalid-id/cards')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ question: 'Q', answer: 'A' })
        .expect(400);
    });
  });

  // ── 6. PATCH /v1/flashcards/:cardId/progress ───────────────────────────

  describe('PATCH /v1/flashcards/:cardId/progress', () => {
    it('should return 401 without JWT', () => {
      return request(app.getHttpServer())
        .patch(`/v1/flashcards/${testCardId}/progress`)
        .send({ isMarked: true })
        .expect(401);
    });

    it('should return 400 for invalid cardId', () => {
      return request(app.getHttpServer())
        .patch('/v1/flashcards/invalid-id/progress')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ isMarked: true })
        .expect(400);
    });

    it('should create new progress (upsert)', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/flashcards/${testCardId}/progress`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ isMarked: true })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.isMarked).toBe(true);
      expect(response.body.data.isCompleted).toBe(false);
    });
  });

  // ── 7. GET /v1/flashcards/sets/:setId/progress ─────────────────────────

  describe('GET /v1/flashcards/sets/:setId/progress', () => {
    it('should return progress for cards in a set', async () => {
      const response = await request(app.getHttpServer())
        .get(`/v1/flashcards/sets/${testSetId}/progress`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
    });
  });

  // ── 8. POST /v1/flashcards/sets/:setId/save ────────────────────────────

  describe('POST /v1/flashcards/sets/:setId/save', () => {
    it('should return 401 without JWT', () => {
      return request(app.getHttpServer())
        .post(`/v1/flashcards/sets/${testSetId}/save`)
        .expect(401);
    });

    it('should save a set (toggle on)', async () => {
      const response = await request(app.getHttpServer())
        .post(`/v1/flashcards/sets/${testSetId}/save`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.saved).toBe(true);
    });

    it('should unsave a set (toggle off)', async () => {
      const response = await request(app.getHttpServer())
        .post(`/v1/flashcards/sets/${testSetId}/save`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.saved).toBe(false);
    });
  });

  // ── 9. GET /v1/flashcards/sets/saved ────────────────────────────────────

  describe('GET /v1/flashcards/sets/saved', () => {
    it('should return saved sets', async () => {
      // Save the set first
      await request(app.getHttpServer())
        .post(`/v1/flashcards/sets/${testSetId}/save`)
        .set('Authorization', `Bearer ${accessToken}`);

      const response = await request(app.getHttpServer())
        .get('/v1/flashcards/sets/saved')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  // ── 10. DELETE /v1/flashcards/sets/:setId ───────────────────────────────

  describe('DELETE /v1/flashcards/sets/:setId', () => {
    it('should delete a set and its cards', async () => {
      const response = await request(app.getHttpServer())
        .delete(`/v1/flashcards/sets/${testSetId}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      // Set testSetId to null so afterAll cleanup skips
      testSetId = '';
    });
  });
});
