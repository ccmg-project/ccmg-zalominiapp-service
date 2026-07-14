import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Expose, Transform } from 'class-transformer';
import { ExamCategory } from 'src/modules/exams/public-api';

export class EssayAnnotationResponseDto {
  @ApiProperty({ description: 'Thuật ngữ được chú thích' })
  term: string;

  @ApiProperty({ description: 'ID thuật ngữ trong từ điển' })
  dictionaryId: string;

  @ApiProperty({ description: 'Vị trí bắt đầu trong content' })
  startIndex: number;

  @ApiProperty({ description: 'Vị trí kết thúc trong content' })
  endIndex: number;

  @ApiProperty({
    description: 'Vùng dữ liệu được chú thích',
    example: 'content',
  })
  field: string;
}

export class EssayEditorResponseDto {
  @ApiProperty({ description: 'ID người chỉnh sửa' })
  id: string;

  @ApiProperty({ description: 'Tên đăng nhập người chỉnh sửa' })
  username: string;

  @ApiProperty({ description: 'Tên hiển thị người chỉnh sửa' })
  displayName: string;
}

export class EssayResponseDto {
  @ApiProperty({
    description: 'ID bài luận',
    example: '664a1b2c3d4e5f6a7b8c9d0e',
  })
  @Expose()
  @Transform(({ obj }) => obj._id?.toString() ?? obj.id)
  id: string;

  @ApiProperty({
    description: 'Nội dung bài luận',
    example: 'Hợp đồng dân sự là sự thỏa thuận giữa các bên về việc xác lập...',
  })
  @Expose()
  content: string;

  @ApiPropertyOptional({
    description: 'Tag phân loại',
    example: 'hợp đồng',
  })
  @Expose()
  tag: string;

  @ApiProperty({
    description: 'Danh mục',
    enum: ExamCategory,
    example: ExamCategory.CHUYEN_MON,
  })
  @Expose()
  category: ExamCategory;

  @ApiPropertyOptional({
    description: 'Số chuyên đề của câu tự luận',
    example: 3,
    nullable: true,
  })
  @Expose()
  topicNumber: number | null;

  @ApiProperty({
    description: 'Danh sách từ khóa',
    type: [String],
    example: ['hợp đồng', 'dân sự'],
  })
  @Expose()
  keywords: string[];

  @ApiProperty({
    description: 'Đã xác minh',
    example: false,
  })
  @Expose()
  isVerified: boolean;

  @ApiProperty({
    description: 'Đang cập nhật theo luật mới',
    example: false,
  })
  @Expose()
  isLawUpdating: boolean;

  @ApiProperty({
    description: 'Câu tự luận ưu tiên',
    example: false,
  })
  @Expose()
  isPriority: boolean;

  @ApiProperty({
    description: 'Danh sách chú thích thuật ngữ trong nội dung',
    type: [EssayAnnotationResponseDto],
  })
  @Expose()
  annotations: EssayAnnotationResponseDto[];

  @ApiPropertyOptional({
    description: 'Người chỉnh sửa gần nhất',
    type: EssayEditorResponseDto,
    nullable: true,
  })
  @Expose()
  lastEditedBy: EssayEditorResponseDto | null;

  @ApiProperty({
    description: 'Thời gian tạo',
    example: '2026-04-19T07:00:00.000Z',
  })
  @Expose()
  createdAt: Date;

  @ApiProperty({
    description: 'Thời gian cập nhật',
    example: '2026-04-19T08:00:00.000Z',
  })
  @Expose()
  updatedAt: Date;
}

export class EssayCategoriesResponseDto {
  @ApiProperty({
    description: 'Danh sách các danh mục essay',
    type: [String],
    enum: ExamCategory,
    example: [ExamCategory.CHUYEN_MON, ExamCategory.CO_SO],
  })
  categories: ExamCategory[];
}
