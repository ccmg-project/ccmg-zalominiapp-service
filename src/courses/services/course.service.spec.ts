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
    it('should throw BadRequestException if name is not provided', async () => {
      await expect(
        service.createCourse({ description: 'test' }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should create and return a course', async () => {
      repository.create.mockResolvedValue(mockCourse as any);
      const result = await service.createCourse({ name: 'Test Course' });
      expect(result).toEqual(mockCourse);
      expect(repository.create).toHaveBeenCalledWith({ name: 'Test Course' });
    });
  });

  describe('getAllCourses', () => {
    it('should return an array of courses', async () => {
      repository.findAll.mockResolvedValue([mockCourse] as any);
      const result = await service.getAllCourses();
      expect(result).toEqual([mockCourse]);
      expect(repository.findAll).toHaveBeenCalled();
    });
  });

  describe('getCourseById', () => {
    it('should throw NotFoundException if course is not found', async () => {
      repository.findById.mockResolvedValue(null);
      await expect(service.getCourseById('invalid_id')).rejects.toThrow(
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
      repository.update.mockResolvedValue(null);
      await expect(
        service.updateCourse('invalid_id', { name: 'New Name' }),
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
      repository.delete.mockResolvedValue(null);
      await expect(service.deleteCourse('invalid_id')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should delete and return a success message', async () => {
      repository.delete.mockResolvedValue(mockCourse as any);
      const result = await service.deleteCourse(mockCourse._id);
      expect(result).toEqual({ message: 'Course deleted successfully' });
      expect(repository.delete).toHaveBeenCalledWith(mockCourse._id);
    });
  });
});
