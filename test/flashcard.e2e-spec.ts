import { Test, TestingModule } from "@nestjs/testing";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import request from "supertest";
import { AppModule } from "./../src/app.module";
import { Model, Types } from "mongoose";
import { getModelToken } from "@nestjs/mongoose";
import { JwtService } from "@nestjs/jwt";
import { Flashcard } from "./../src/flashcards/schemas/flashcard.schema";
import { UserCardProgress } from "./../src/flashcards/schemas/user-card-progress.schema";
import { UserSavedSet } from "./../src/flashcards/schemas/user-saved-set.schema";

describe("FlashcardController (e2e)", () => {
  let app: INestApplication;
  let flashcardModel: Model<Flashcard>;
  let progressModel: Model<UserCardProgress>;
  let savedSetModel: Model<UserSavedSet>;
  let jwtService: JwtService;
  let accessToken: string;

  const testUserId = new Types.ObjectId().toHexString();
  const testSetId = new Types.ObjectId().toHexString();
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
    progressModel = moduleFixture.get<Model<UserCardProgress>>(
      getModelToken(UserCardProgress.name),
    );
    savedSetModel = moduleFixture.get<Model<UserSavedSet>>(
      getModelToken(UserSavedSet.name),
    );
    jwtService = moduleFixture.get<JwtService>(JwtService);

    // Generate test JWT
    accessToken = jwtService.sign({ sub: testUserId, provider: "email" });
  });

  afterAll(async () => {
    // Cleanup test data
    await flashcardModel.deleteMany({ setId: new Types.ObjectId(testSetId) });
    await progressModel.deleteMany({ userId: new Types.ObjectId(testUserId) });
    await savedSetModel.deleteMany({ userId: new Types.ObjectId(testUserId) });
    await app.close();
  });

  // ── 1. GET /v1/flashcards?setId= ────────────────────────────────────────

  describe("GET /v1/flashcards", () => {
    it("should return 401 without JWT", () => {
      return request(app.getHttpServer())
        .get(`/v1/flashcards?setId=${testSetId}`)
        .expect(401);
    });

    it("should return 400 when setId is missing", () => {
      return request(app.getHttpServer())
        .get("/v1/flashcards")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(400);
    });

    it("should return cards for a valid setId", async () => {
      const response = await request(app.getHttpServer())
        .get(`/v1/flashcards?setId=${testSetId}`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(Array.isArray(response.body.data)).toBe(true);
    });
  });

  // ── 2. POST /v1/flashcards/:setId/cards ─────────────────────────────────

  describe("POST /v1/flashcards/:setId/cards", () => {
    it("should return 401 without JWT", () => {
      return request(app.getHttpServer())
        .post(`/v1/flashcards/${testSetId}/cards`)
        .send({ question: "Q", answer: "A" })
        .expect(401);
    });

    it("should return 400 when question is missing", () => {
      return request(app.getHttpServer())
        .post(`/v1/flashcards/${testSetId}/cards`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ answer: "A" })
        .expect(400);
    });

    it("should return 400 when answer is missing", () => {
      return request(app.getHttpServer())
        .post(`/v1/flashcards/${testSetId}/cards`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ question: "Q" })
        .expect(400);
    });

    it("should create a card successfully", async () => {
      const response = await request(app.getHttpServer())
        .post(`/v1/flashcards/${testSetId}/cards`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({
          question: "What is NestJS?",
          answer: "A Node.js framework",
          hint: "Think TypeScript",
        })
        .expect(201);

      expect(response.body.success).toBe(true);
      expect(response.body.data).toHaveProperty("_id");
      expect(response.body.data.question).toBe("What is NestJS?");
      testCardId = response.body.data._id;
    });

    it("should return 400 for invalid setId format", () => {
      return request(app.getHttpServer())
        .post("/v1/flashcards/invalid-id/cards")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ question: "Q", answer: "A" })
        .expect(400);
    });
  });

  // ── 3. PATCH /v1/flashcards/:cardId/progress ───────────────────────────

  describe("PATCH /v1/flashcards/:cardId/progress", () => {
    it("should return 401 without JWT", () => {
      return request(app.getHttpServer())
        .patch(`/v1/flashcards/${testCardId}/progress`)
        .send({ isMarked: true })
        .expect(401);
    });

    it("should return 400 for invalid cardId", () => {
      return request(app.getHttpServer())
        .patch("/v1/flashcards/invalid-id/progress")
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ isMarked: true })
        .expect(400);
    });

    it("should return 404 for non-existent cardId", () => {
      const fakeId = new Types.ObjectId().toHexString();
      return request(app.getHttpServer())
        .patch(`/v1/flashcards/${fakeId}/progress`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ isMarked: true })
        .expect(404);
    });

    it("should create new progress (upsert)", async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/flashcards/${testCardId}/progress`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ isMarked: true })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.isMarked).toBe(true);
      expect(response.body.data.isCompleted).toBe(false);
    });

    it("should update existing progress (upsert)", async () => {
      const response = await request(app.getHttpServer())
        .patch(`/v1/flashcards/${testCardId}/progress`)
        .set("Authorization", `Bearer ${accessToken}`)
        .send({ isCompleted: true })
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.isCompleted).toBe(true);
      // isMarked should remain from previous upsert
      expect(response.body.data.isMarked).toBe(true);
    });
  });

  // ── 4. POST /v1/flashcards/sets/:setId/save ────────────────────────────

  describe("POST /v1/flashcards/sets/:setId/save", () => {
    it("should return 401 without JWT", () => {
      return request(app.getHttpServer())
        .post(`/v1/flashcards/sets/${testSetId}/save`)
        .expect(401);
    });

    it("should return 400 for invalid setId", () => {
      return request(app.getHttpServer())
        .post("/v1/flashcards/sets/invalid-id/save")
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(400);
    });

    it("should save a set (toggle on)", async () => {
      const response = await request(app.getHttpServer())
        .post(`/v1/flashcards/sets/${testSetId}/save`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.saved).toBe(true);
    });

    it("should unsave a set (toggle off)", async () => {
      const response = await request(app.getHttpServer())
        .post(`/v1/flashcards/sets/${testSetId}/save`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.success).toBe(true);
      expect(response.body.data.saved).toBe(false);
    });

    it("should save again (toggle back on)", async () => {
      const response = await request(app.getHttpServer())
        .post(`/v1/flashcards/sets/${testSetId}/save`)
        .set("Authorization", `Bearer ${accessToken}`)
        .expect(200);

      expect(response.body.data.saved).toBe(true);
    });
  });
});
