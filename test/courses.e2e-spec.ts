import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from './../src/app.module';
import { Model } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { Course } from '../src/modules/courses/schemas/course.schema';

describe('CourseController (e2e)', () => {
  let app: INestApplication;
  let courseModel: Model<Course>;
  let testCourseId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    courseModel = moduleFixture.get<Model<Course>>(getModelToken(Course.name));
  });

  afterAll(async () => {
    if (testCourseId) {
      await courseModel.findByIdAndDelete(testCourseId);
    }
    await app.close();
  });

  it('/v1/courses (POST) - should create a course', async () => {
    const createData = {
      name: 'E2E Test Course',
      description: 'Test description',
      thumbnail: 'http://example.com/thumb.jpg',
    };

    const response = await request(app.getHttpServer())
      .post('/v1/courses')
      .send(createData)
      .expect(201);

    expect(response.body).toHaveProperty('_id');
    expect(response.body.name).toBe(createData.name);
    testCourseId = response.body._id; // Save for cleanup and subsequent tests
  });

  it('/v1/courses (GET) - should get all courses', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/courses')
      .expect(200);

    expect(Array.isArray(response.body)).toBeTruthy();
    const course = response.body.find((c: any) => c._id === testCourseId);
    expect(course).toBeDefined();
  });

  it('/v1/courses/:id (GET) - should get a specific course', async () => {
    const response = await request(app.getHttpServer())
      .get(`/v1/courses/${testCourseId}`)
      .expect(200);

    expect(response.body).toHaveProperty('_id', testCourseId);
  });

  it('/v1/courses/:id (PUT) - should update a course', async () => {
    const updateData = { name: 'E2E Updated Course' };

    const response = await request(app.getHttpServer())
      .put(`/v1/courses/${testCourseId}`)
      .send(updateData)
      .expect(200);

    expect(response.body.name).toBe(updateData.name);
  });

  it('/v1/courses/:id (DELETE) - should delete a course', async () => {
    const response = await request(app.getHttpServer())
      .delete(`/v1/courses/${testCourseId}`)
      .expect(200);

    expect(response.body).toHaveProperty(
      'message',
      'Course deleted successfully',
    );

    // Verify it is deleted
    await request(app.getHttpServer())
      .get(`/v1/courses/${testCourseId}`)
      .expect(404);
  });
});
