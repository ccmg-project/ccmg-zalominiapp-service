import { Test, TestingModule } from '@nestjs/testing';
import { CourseController } from './courses.controller';
import { CourseService } from './services/course.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';
import { QueryCourseDto } from './dto/query-course.dto';
import { CACHE_MANAGER } from '@nestjs/cache-manager';

describe('CourseController', () => {
  let controller: CourseController;
  let service: jest.Mocked<CourseService>;

  const mockCourse = {
    _id: '12345',
    name: 'Test Course',
    description: 'Test description',
    thumbnail: 'http://example.com/thumb.jpg',
  };

  const mockCourseService = {
    createCourse: jest.fn(),
    getAllCourses: jest.fn(),
    getCourseById: jest.fn(),
    updateCourse: jest.fn(),
    deleteCourse: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CourseController],
      providers: [
        {
          provide: CourseService,
          useValue: mockCourseService,
        },
        {
          provide: CACHE_MANAGER,
          useValue: {
            get: jest.fn(),
            set: jest.fn(),
            del: jest.fn(),
          },
        },
      ],
    }).compile();

    controller = module.get<CourseController>(CourseController);
    service = module.get(CourseService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should create a course', async () => {
      const dto: CreateCourseDto = {
        name: 'Test Course',
        description: 'Test description',
        thumbnail: 'http://example.com/thumb.jpg',
      };
      service.createCourse.mockResolvedValue(mockCourse as any);

      const result = await controller.create(dto);
      expect(result).toEqual(mockCourse);
      expect(service.createCourse).toHaveBeenCalledWith(dto);
    });
  });

  describe('findAll', () => {
    it('should return an array of courses', async () => {
      const query: QueryCourseDto = { sortByCreatedAt: 'desc' };
      service.getAllCourses.mockResolvedValue([mockCourse] as any);

      const result = await controller.findAll(query);
      expect(result).toEqual([mockCourse]);
      expect(service.getAllCourses).toHaveBeenCalledWith(query);
    });
  });

  describe('findOne', () => {
    it('should return a course by id', async () => {
      service.getCourseById.mockResolvedValue(mockCourse as any);

      const result = await controller.findOne('12345');
      expect(result).toEqual(mockCourse);
      expect(service.getCourseById).toHaveBeenCalledWith('12345');
    });
  });

  describe('update', () => {
    it('should update a course', async () => {
      const dto: UpdateCourseDto = { name: 'Updated name' };
      const updatedCourse = { ...mockCourse, name: 'Updated name' };
      service.updateCourse.mockResolvedValue(updatedCourse as any);

      const result = await controller.update('12345', dto);
      expect(result).toEqual(updatedCourse);
      expect(service.updateCourse).toHaveBeenCalledWith('12345', dto);
    });
  });

  describe('remove', () => {
    it('should delete a course', async () => {
      service.deleteCourse.mockResolvedValue({
        message: 'Course deleted successfully',
      });

      const result = await controller.remove('12345');
      expect(result).toEqual({ message: 'Course deleted successfully' });
      expect(service.deleteCourse).toHaveBeenCalledWith('12345');
    });
  });
});
