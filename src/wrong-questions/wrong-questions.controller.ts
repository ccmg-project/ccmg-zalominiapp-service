import { Controller, Get, Post, Body, Param, HttpStatus, HttpCode, Req } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiOkResponse, ApiParam } from '@nestjs/swagger';
import { WrongQuestionsService } from './services/wrong-questions/wrong-questions.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApiResponse } from '../common/response/api-response';

@ApiTags('Wrong Questions (Mistake Bank)')
@ApiBearerAuth()
@Controller('v1/wrong-questions')
export class WrongQuestionsController {
  constructor(private readonly service: WrongQuestionsService) {}

  @Get()
  @ApiOperation({ summary: 'Lấy danh sách các câu hỏi hay làm sai' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async getMyMistakes(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.service.getMyWrongQuestions(userId);
    return ApiResponse.success(result, 'Lấy danh sách câu hỏi sai thành công', HttpStatus.OK, req.url);
  }

  @Get('statistics')
  @ApiOperation({ summary: 'Lấy thống kê Mistake Bank' })
  @ApiOkResponse({ description: 'Lấy thống kê thành công' })
  async getStats(@Req() req: Request, @CurrentUser('id') userId: string) {
    const result = await this.service.getMyStatistics(userId);
    return ApiResponse.success(result, 'Lấy thống kê thành công', HttpStatus.OK, req.url);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Làm lại một câu hỏi sai' })
  @ApiParam({ name: 'id', description: 'ID của bản ghi WrongQuestion (không phải ID của Question gốc)' })
  async submitRetry(
    @Req() req: Request,
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body('chosenOption') chosenOption: string,
  ) {
    const result = await this.service.submitRetry(userId, id, chosenOption);
    return ApiResponse.success(
      result, 
      result.success ? 'Giải quyết câu hỏi sai thành công' : 'Câu trả lời chưa chính xác', 
      HttpStatus.OK, 
      req.url
    );
  }

  @Post('sync')
  @ApiOperation({ summary: 'Đồng bộ câu hỏi sai từ lịch sử thi cũ' })
  async syncOldData(@Req() req: Request) {
    const result = await this.service.syncFromExistingHistory();
    return ApiResponse.success(result, 'Đồng bộ dữ liệu thành công', HttpStatus.OK, req.url);
  }
}
