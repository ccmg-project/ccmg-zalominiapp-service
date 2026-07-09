import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from '../../common/response/api-response';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Permissions } from '../permissions/decorators/permission.decorator';
import {
  CreateCustomExamDto,
  SubmitCustomExamDto,
} from './dto/create-custom-exam.dto';
import { CustomExamService } from './services/custom-exam.service';
import { ExamCategory } from '../exams/schemas/exam.schema';

@ApiTags('Custom Exams')
@ApiBearerAuth()
@Controller('v1/custom-exams')
export class CustomExamsController {
  constructor(private readonly customExamService: CustomExamService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Permissions('create:custom-exams')
  @ApiOperation({
    summary:
      'Tao de thi tuy chinh, moi user chi co 1 de co so va 1 de chuyen mon dang ton tai',
  })
  async create(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateCustomExamDto,
    @Query('lang') lang?: string, // Ngôn ngữ của người dùng để BE trả về bản dịch câu hỏi đúng
  ) {
    const result = await this.customExamService.create(userId, dto, lang);
    return ApiResponse.success(
      result,
      'Tao de thi tuy chinh thanh cong',
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @Permissions('delete:custom-exams')
  @ApiOperation({
    summary: 'Xoa de thi tuy chinh hien tai cua user',
  })
  async deleteMyCustomExam(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Query('category') category?: ExamCategory,
  ) {
    const result = await this.customExamService.deleteMyCustomExam(
      userId,
      category,
    );
    return ApiResponse.success(
      result,
      'Xoa de thi tuy chinh thanh cong',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post('submit')
  @HttpCode(HttpStatus.OK)
  @Permissions('create:custom-exams')
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description:
      'Unique key for this submit attempt. Reuse the same key only when retrying the exact same request.',
    example: 'custom-exam-submit-550e8400-e29b-41d4-a716-446655440000',
  })
  @ApiOperation({
    summary: 'Nop de thi tuy chinh va luu truc tiep vao lich su thi',
  })
  async submit(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Body() dto: SubmitCustomExamDto,
    @Query('lang') lang?: string,
  ) {
    const result = await this.customExamService.submit(userId, dto, lang);
    return ApiResponse.success(
      result,
      'Nop de thi tuy chinh thanh cong',
      HttpStatus.OK,
      req.url,
    );
  }
}
