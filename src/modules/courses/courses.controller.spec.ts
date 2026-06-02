import { Test, TestingModule } from '@nestjs/testing';
import { CourseController } from './courses.controller';
import { CourseService } from './services/course.service';
import { CreateCourseRequestDto } from './dto/create-course.request.dto';
import { UpdateCourseRequestDto } from './dto/update-course.request.dto';
import { QueryCourseRequestDto } from './dto/query-course.request.dto';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ApiResponse } from '../../common/response/api-response';
import { HttpStatus } from '@nestjs/common';

describe('CourseController', () => {
  let controller: CourseController;
  let service: jest.Mocked<CourseService>;

  const mockCourse = {
    _id: '12345',
    name: 'Test Course',
    description: 'Test description',
    thumbnail: 'http://example.com/thumb.jpg',
  };

  const mockReq = { url: '/v1/courses' } as any;
  const mockTimestamp = '2026-04-02T08:27:52Z';

  const mockCourseService = {
    createCourse: jest.fn(),
    getAllCourses: jest.fn(),
    getCourseById: jest.fn(),
    updateCourse: jest.fn(),
    deleteCourse: jest.fn(),
  };

  beforeEach(async () => {
    jest.spyOn(Date.prototype, 'toISOString').mockReturnValue(mockTimestamp);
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
      const dto: CreateCourseRequestDto = {
        name: 'Test Course',
        description: 'Test description',
        thumbnail: 'http://example.com/thumb.jpg',
      };
      service.createCourse.mockResolvedValue(mockCourse as any);

      const result = await controller.create(mockReq, dto);
      expect(result).toEqual(
        ApiResponse.success(
          mockCourse,
          'Tạo khóa học thành công',
          HttpStatus.CREATED,
          mockReq.url,
        ),
      );
      expect(service.createCourse).toHaveBeenCalledWith(dto);
    });
  });

  describe('findAll', () => {
    it('should return courses', async () => {
      const query: QueryCourseRequestDto = { sortByCreatedAt: 'desc' };
      const mockResult = [mockCourse];
      service.getAllCourses.mockResolvedValue(mockResult as any);

      const result = await controller.findAll(mockReq, query);
      expect(result).toEqual(
        ApiResponse.success(
          mockResult,
          'Lấy danh sách khóa học thành công',
          HttpStatus.OK,
          mockReq.url,
        ),
      );
      expect(service.getAllCourses).toHaveBeenCalledWith(query);
    });
  });

  describe('findOne', () => {
    it('should return a course by id', async () => {
      service.getCourseById.mockResolvedValue(mockCourse as any);

      const result = await controller.findOne(mockReq, '12345');
      expect(result).toEqual(
        ApiResponse.success(
          mockCourse,
          'Lấy thông tin khóa học thành công',
          HttpStatus.OK,
          mockReq.url,
        ),
      );
      expect(service.getCourseById).toHaveBeenCalledWith('12345');
    });
  });

  describe('update', () => {
    it('should update a course', async () => {
      const dto: UpdateCourseRequestDto = { name: 'Updated name' };
      const updatedCourse = { ...mockCourse, name: 'Updated name' };
      service.updateCourse.mockResolvedValue(updatedCourse as any);

      const result = await controller.update(mockReq, '12345', dto);
      expect(result).toEqual(
        ApiResponse.success(
          updatedCourse,
          'Cập nhật khóa học thành công',
          HttpStatus.OK,
          mockReq.url,
        ),
      );
      expect(service.updateCourse).toHaveBeenCalledWith('12345', dto);
    });
  });

  describe('remove', () => {
    it('should delete a course', async () => {
      service.deleteCourse.mockResolvedValue(undefined);

      const result = await controller.remove(mockReq, '12345');
      expect(result).toEqual(
        ApiResponse.success(
          undefined,
          'Xóa khóa học thành công',
          HttpStatus.OK,
          mockReq.url,
        ),
      );
      expect(service.deleteCourse).toHaveBeenCalledWith('12345');
    });
  });
});
