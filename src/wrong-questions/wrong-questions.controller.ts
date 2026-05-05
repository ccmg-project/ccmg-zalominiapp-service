import { Controller, Get, Post, Body, Param, HttpStatus, HttpCode, Req, Query, Delete } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiParam } from '@nestjs/swagger';
import { WrongQuestionsService } from './services/wrong-questions/wrong-questions.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApiResponse } from '../common/response/api-response';
import { SubmitAnswerDto } from './dto/submit-answer.dto';
import { Permissions } from 'src/permissions/decorators/permission.decorator';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';

@ApiTags('Wrong Questions (Mistake Bank)')
@ApiBearerAuth()
@Controller('v1/wrong-questions')
export class WrongQuestionsController {
  constructor(private readonly service: WrongQuestionsService) {}

  @Get()
  @Permissions('read:wrong-questions')
  @ApiOperation({ summary: 'Lấy danh sách các câu hỏi hay làm sai' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async getMyMistakes(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Query() query: PaginationQueryDto,
  ) {
    const { data, total, page, limit } = await this.service.getMyWrongQuestions(userId, query);
    return ApiResponse.success(
      data, 
      'Lấy danh sách câu hỏi sai thành công', 
      HttpStatus.OK, 
      req.url,
      { total, page, limit }
    );
  }

  @Get('statistics')
  @Permissions('read:wrong-questions')
  @ApiOperation({ summary: 'Lấy thống kê Mistake Bank' })
  @ApiOkResponse({ description: 'Lấy thống kê thành công' })
  async getStats(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.service.getMyStatistics(userId);
    return ApiResponse.success(result, 'Lấy thống kê thành công', HttpStatus.OK, req.url);
  }

  @Post(':id/submit')
  @Permissions('update:wrong-questions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Làm lại một câu hỏi sai' })
  @ApiParam({ name: 'id', description: 'ID của bản ghi WrongQuestion (không phải ID của Question gốc)' })
  async submitRetry(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: SubmitAnswerDto,
  ) {
    const result = await this.service.submitRetry(userId, id, body.chosenOption);
    return ApiResponse.success(
      result, 
      result.success ? 'Giải quyết câu hỏi sai thành công' : 'Câu trả lời chưa chính xác', 
      HttpStatus.OK, 
      req.url
    );
  }

  @Delete()
  @Permissions('update:wrong-questions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xóa toàn bộ danh sách câu hỏi sai' })
  async clearAll(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
  ) {
    await this.service.clearMyWrongQuestions(userId);
    return ApiResponse.success(null, 'Xóa toàn bộ câu hỏi sai thành công', HttpStatus.OK, req.url);
  }

}
