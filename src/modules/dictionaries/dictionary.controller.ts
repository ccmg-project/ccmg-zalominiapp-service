import { Controller, Get, Param, Query, UseInterceptors, Req, HttpStatus } from '@nestjs/common';
import { CacheInterceptor } from '@nestjs/cache-manager';
import { ApiTags, ApiBearerAuth, ApiOperation, ApiOkResponse } from '@nestjs/swagger';
import { DictionaryService } from './services/dictionary.service';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';
import { ApiResponse } from '../../common/response/api-response';

@ApiTags('Dictionaries')
@ApiBearerAuth()
@Controller('v1/dictionaries')
export class DictionaryController {
  constructor(private readonly dictionaryService: DictionaryService) { }

  @Get()
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Lấy danh sách từ điển pháp lý' })
  @ApiOkResponse({ description: 'Lấy danh sách thành công' })
  async findAll(
    @Req() req: Request,
    @Query() query: PaginationQueryDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const result = await this.dictionaryService.findAll(page, limit);
    return ApiResponse.success(
      result.data,
      'Lấy danh sách từ điển thành công',
      HttpStatus.OK,
      req.url,
      result.pagination
    );
  }

  @Get(':id')
  @UseInterceptors(CacheInterceptor)
  @Permissions('read:dictionaries')
  @ApiOperation({ summary: 'Lấy chi tiết một từ khóa từ điển' })
  @ApiOkResponse({ description: 'Lấy chi tiết thành công' })
  async findOne(
    @Req() req: Request,
    @Param('id') id: string,
  ) {
    const data = await this.dictionaryService.findOne(id);
    return ApiResponse.success(
      data,
      'Lấy chi tiết từ điển thành công',
      HttpStatus.OK,
      req.url
    );
  }
}
