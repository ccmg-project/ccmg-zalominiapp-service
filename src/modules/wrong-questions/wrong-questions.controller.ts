import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  HttpStatus,
  HttpCode,
  Req,
  Query,
  Delete,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiOkResponse,
  ApiParam,
} from '@nestjs/swagger';
import { WrongQuestionsService } from './services/wrong-questions.service';
import { CurrentUser } from 'src/modules/auth/public-api';
import { ApiResponse } from '../../common/response/api-response';
import { SubmitAnswerDto } from './dto/submit-answer.dto';
import { BulkCreateWrongQuestionsDto } from './dto/bulk-create-wrong-questions.dto';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';
import { Permissions } from 'src/modules/permissions/public-api';
import { BulkActionDto } from './dto/bulk-action.dto';
import { IsPublic } from 'src/modules/auth/public-api';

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
    const { data, total, page, limit } = await this.service.getMyWrongQuestions(
      userId,
      query,
    );
    return ApiResponse.success(
      data,
      'Lấy danh sách câu hỏi sai thành công',
      HttpStatus.OK,
      req.url,
      { total, page, limit },
    );
  }

  @Get('statistics')
  @Permissions('read:wrong-questions')
  @ApiOperation({ summary: 'Lấy thống kê Mistake Bank' })
  @ApiOkResponse({ description: 'Lấy thống kê thành công' })
  async getStats(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.service.getMyStatistics(userId);
    return ApiResponse.success(
      result,
      'Lấy thống kê thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Post('bulk')
  @Permissions('create:wrong-questions')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Thêm hàng loạt câu hỏi sai' })
  async bulkCreate(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Body() body: BulkCreateWrongQuestionsDto,
  ) {
    await this.service.bulkCreateFromIds(userId, body.questionIds, body.examId);
    return ApiResponse.success(
      null,
      `Đã thêm ${body.questionIds.length} câu hỏi vào danh sách sai`,
      HttpStatus.CREATED,
      req.url,
    );
  }

  @Post(':id/submit')
  @Permissions('update:wrong-questions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Làm lại một câu hỏi sai' })
  @ApiParam({
    name: 'id',
    description:
      'ID của bản ghi WrongQuestion (không phải ID của Question gốc)',
  })
  async submitRetry(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() body: SubmitAnswerDto,
  ) {
    const result = await this.service.submitRetry(
      userId,
      id,
      body.chosenOption,
    );
    return ApiResponse.success(result, result.message, HttpStatus.OK, req.url);
  }

  @Delete('clear/all')
  @Permissions('delete:wrong-questions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xóa toàn bộ danh sách câu hỏi sai' })
  async clearAll(@Req() req: Request, @CurrentUser('id') userId: string) {
    await this.service.clearMyWrongQuestions(userId);
    return ApiResponse.success(
      null,
      'Xóa toàn bộ câu hỏi sai thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  @Put('solve')
  @Permissions('update:wrong-questions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Xóa mềm (Chuyển trạng thái sang SOLVED) 1 hoặc nhiều câu hỏi sai',
  })
  async softDelete(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Body() body: BulkActionDto,
  ) {
    await this.service.softDeleteBulk(userId, body.ids);
    return ApiResponse.success(
      null,
      `Đã chuyển ${body.ids.length} câu hỏi sai sang trạng thái Đã hoàn thành`,
      HttpStatus.OK,
      req.url,
    );
  }

  @Delete()
  @Permissions('delete:wrong-questions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Xóa cứng 1 hoặc nhiều câu hỏi sai' })
  async hardDelete(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Body() body: BulkActionDto,
  ) {
    await this.service.hardDeleteBulk(userId, body.ids);
    return ApiResponse.success(
      null,
      `Đã xóa hoàn toàn ${body.ids.length} câu hỏi sai`,
      HttpStatus.OK,
      req.url,
    );
  }
}
