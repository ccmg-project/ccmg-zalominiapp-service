import { Test, TestingModule } from '@nestjs/testing';
import { CourseService } from './course.service';
import { CourseRepository } from '../repositories/course.repository';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';

describe('CourseService', () => {
  let service: CourseService;
  let repository: jest.Mocked<CourseRepository>;

  const mockCourse = {
    _id: new Types.ObjectId().toHexString(),
    name: 'Test Course',
    description: 'A course for testing',
    thumbnail: 'http://test.com/thumb.jpg',
  };

  const mockCourseRepository = {
    create: jest.fn(),
    findAll: jest.fn(),
    findById: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CourseService,
        {
          provide: CourseRepository,
          useValue: mockCourseRepository,
        },
      ],
    }).compile();

    service = module.get<CourseService>(CourseService);
    repository = module.get(CourseRepository);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('createCourse', () => {
    it('should create and return a course', async () => {
      repository.create.mockResolvedValue(mockCourse as any);
      const result = await service.createCourse({ name: 'Test Course' });
      expect(result).toEqual(mockCourse);
      expect(repository.create).toHaveBeenCalledWith({ name: 'Test Course' });
    });
  });

  describe('getAllCourses', () => {
    it('should return courses', async () => {
      const mockResult = [mockCourse];
      repository.findAll.mockResolvedValue(mockResult as any);
      const result = await service.getAllCourses();
      expect(result).toEqual(mockResult);
      expect(repository.findAll).toHaveBeenCalled();
    });
  });

  describe('getCourseById', () => {
    it('should throw NotFoundException if course is not found', async () => {
      const missingId = new Types.ObjectId().toHexString();
      repository.findById.mockResolvedValue(null);
      await expect(service.getCourseById(missingId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should return the course if found', async () => {
      repository.findById.mockResolvedValue(mockCourse as any);
      const result = await service.getCourseById(mockCourse._id);
      expect(result).toEqual(mockCourse);
    });
  });

  describe('updateCourse', () => {
    it('should throw NotFoundException if course to update is not found', async () => {
      const missingId = new Types.ObjectId().toHexString();
      repository.update.mockResolvedValue(null);
      await expect(
        service.updateCourse(missingId, { name: 'New Name' }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should update and return the course', async () => {
      repository.update.mockResolvedValue({
        ...mockCourse,
        name: 'New Name',
      } as any);
      const result = await service.updateCourse(mockCourse._id, {
        name: 'New Name',
      });
      expect(result.name).toEqual('New Name');
    });
  });

  describe('deleteCourse', () => {
    it('should throw NotFoundException if course to delete is not found', async () => {
      const missingId = new Types.ObjectId().toHexString();
      repository.delete.mockResolvedValue(null);
      await expect(service.deleteCourse(missingId)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should delete a course successfully', async () => {
      repository.delete.mockResolvedValue(mockCourse as any);
      await service.deleteCourse(mockCourse._id);
      expect(repository.delete).toHaveBeenCalledWith(mockCourse._id);
    });
  });
});
