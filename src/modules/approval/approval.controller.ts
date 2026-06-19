import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { ApiResponse } from '../../common/response/api-response';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserDto } from '../auth/interfaces/auth.interface';
import { Permissions } from '../permissions/decorators/permission.decorator';
import {
  ApprovalBatchAction,
  ApprovalBatchService,
} from './core/approval-batch.service';
import { ApprovalReviewService } from './core/approval-review.service';
import { ApprovalActionDto } from './dto/approval-action.dto';
import {
  ApprovalBatchActionDto,
  ApprovalBatchQueryDto,
  ApprovalBatchSelectedActionDto,
} from './dto/approval-batch.dto';
import { ApprovalBulkActionDto } from './dto/approval-bulk-action.dto';
import {
  ChangeRequestRepository,
} from './repositories/change-request.repository';
import type { ChangeRequestListQuery } from './repositories/change-request.repository';
import { buildApprovalActor } from './utils/approval-actor.util';

@ApiTags('Approval')
@ApiBearerAuth()
@Controller('v1/approval')
export class ApprovalController {
  constructor(
    private readonly changeRequestRepository: ChangeRequestRepository,
    private readonly approvalBatchService: ApprovalBatchService,
    private readonly approvalReviewService: ApprovalReviewService,
  ) {}

  /**
   * Lấy danh sách request approval cho màn hình quản trị.
   */
  @Get('requests')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:approval')
  async listRequests(
    @Req() req: Request,
    @Query() query: ChangeRequestListQuery,
  ) {
    const result = await this.changeRequestRepository.findPaginated(query);
    return ApiResponse.success(
      result,
      'Lấy danh sách yêu cầu duyệt thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo job duyệt hàng loạt request để client polling tiến độ.
   */
  @Post('requests/approve-all')
  @HttpCode(HttpStatus.ACCEPTED)
  @Permissions('update:approval')
  async approveAll(
    @Req() req: Request,
    @Body() dto: ApprovalBulkActionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = this.approvalReviewService.startApproveAllJob({
      reviewer: buildApprovalActor(user),
      reviewNote: dto.reviewNote,
      mode: dto.mode,
      filter: dto.filter,
    });
    return ApiResponse.success(
      result,
      'Đã tạo job duyệt hàng loạt request',
      HttpStatus.ACCEPTED,
      req.url,
    );
  }

  /**
   * Lấy trạng thái job duyệt hàng loạt request.
   */
  @Get('requests/action-jobs/:jobId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:approval')
  async getApproveAllJob(@Req() req: Request, @Param('jobId') jobId: string) {
    const result = this.approvalReviewService.getApproveAllJob(jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái job duyệt hàng loạt thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết một request approval theo requestId.
   */
  @Get('requests/:requestId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:approval')
  async getRequest(@Req() req: Request, @Param('requestId') requestId: string) {
    const result =
      await this.changeRequestRepository.findByRequestId(requestId);
    return ApiResponse.success(
      result,
      'Lấy chi tiết yêu cầu duyệt thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy danh sách lô import cần duyệt.
   */
  @Get('import-batches')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:approval')
  async listImportBatches(
    @Req() req: Request,
    @Query() query: ApprovalBatchQueryDto,
  ) {
    const result = await this.approvalBatchService.listBatches(query);
    return ApiResponse.success(
      result,
      'Lấy danh sách lô duyệt thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Lấy chi tiết lô import kèm danh sách request con.
   */
  @Get('import-batches/:batchId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:approval')
  async getImportBatch(@Req() req: Request, @Param('batchId') batchId: string) {
    const result = await this.approvalBatchService.getBatchDetail(batchId);
    return ApiResponse.success(
      result,
      'Lấy chi tiết lô duyệt thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Tạo job duyệt toàn bộ request còn thao tác được trong lô.
   */
  @Post('import-batches/:batchId/approve-all')
  @HttpCode(HttpStatus.ACCEPTED)
  @Permissions('update:approval')
  async approveImportBatch(
    @Req() req: Request,
    @Param('batchId') batchId: string,
    @Body() dto: ApprovalBatchActionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.approvalBatchService.startBatchActionJob({
      batchId,
      action: ApprovalBatchAction.APPROVE_ALL,
      reviewer: buildApprovalActor(user),
      reviewNote: dto.reviewNote,
      mode: dto.mode,
    });
    return ApiResponse.success(
      result,
      'Đã tạo job duyệt lô import',
      HttpStatus.ACCEPTED,
      req.url,
    );
  }

  /**
   * Tạo job từ chối toàn bộ request còn thao tác được trong lô.
   */
  @Post('import-batches/:batchId/reject-all')
  @HttpCode(HttpStatus.ACCEPTED)
  @Permissions('update:approval')
  async rejectImportBatch(
    @Req() req: Request,
    @Param('batchId') batchId: string,
    @Body() dto: ApprovalBatchActionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.approvalBatchService.startBatchActionJob({
      batchId,
      action: ApprovalBatchAction.REJECT_ALL,
      reviewer: buildApprovalActor(user),
      reviewNote: dto.reviewNote,
      mode: dto.mode,
    });
    return ApiResponse.success(
      result,
      'Đã tạo job từ chối lô import',
      HttpStatus.ACCEPTED,
      req.url,
    );
  }

  /**
   * Tạo job duyệt một phần request trong lô.
   */
  @Post('import-batches/:batchId/approve-selected')
  @HttpCode(HttpStatus.ACCEPTED)
  @Permissions('update:approval')
  async approveSelectedImportBatch(
    @Req() req: Request,
    @Param('batchId') batchId: string,
    @Body() dto: ApprovalBatchSelectedActionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.approvalBatchService.startBatchActionJob({
      batchId,
      action: ApprovalBatchAction.APPROVE_SELECTED,
      reviewer: buildApprovalActor(user),
      reviewNote: dto.reviewNote,
      mode: dto.mode,
      requestIds: dto.requestIds,
    });
    return ApiResponse.success(
      result,
      'Đã tạo job duyệt các request đã chọn',
      HttpStatus.ACCEPTED,
      req.url,
    );
  }

  /**
   * Tạo job từ chối một phần request trong lô.
   */
  @Post('import-batches/:batchId/reject-selected')
  @HttpCode(HttpStatus.ACCEPTED)
  @Permissions('update:approval')
  async rejectSelectedImportBatch(
    @Req() req: Request,
    @Param('batchId') batchId: string,
    @Body() dto: ApprovalBatchSelectedActionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.approvalBatchService.startBatchActionJob({
      batchId,
      action: ApprovalBatchAction.REJECT_SELECTED,
      reviewer: buildApprovalActor(user),
      reviewNote: dto.reviewNote,
      mode: dto.mode,
      requestIds: dto.requestIds,
    });
    return ApiResponse.success(
      result,
      'Đã tạo job từ chối các request đã chọn',
      HttpStatus.ACCEPTED,
      req.url,
    );
  }

  /**
   * Lấy trạng thái job xử lý lô import để frontend polling.
   */
  @Get('import-batches/:batchId/action-jobs/:jobId')
  @HttpCode(HttpStatus.OK)
  @Permissions('read:approval')
  async getImportBatchJob(
    @Req() req: Request,
    @Param('batchId') batchId: string,
    @Param('jobId') jobId: string,
  ) {
    const result = this.approvalBatchService.getBatchActionJob(batchId, jobId);
    return ApiResponse.success(
      result,
      'Lấy trạng thái job xử lý lô duyệt thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Duyệt request và apply sang môi trường đích.
   */
  @Post('requests/:requestId/approve')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:approval')
  async approve(
    @Req() req: Request,
    @Param('requestId') requestId: string,
    @Body() dto: ApprovalActionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.approvalReviewService.approve(
      requestId,
      buildApprovalActor(user),
      dto.reviewNote,
    );
    return ApiResponse.success(
      result,
      'Duyệt yêu cầu thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Từ chối request và rollback dữ liệu test nếu handler hỗ trợ.
   */
  @Post('requests/:requestId/reject')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:approval')
  async reject(
    @Req() req: Request,
    @Param('requestId') requestId: string,
    @Body() dto: ApprovalActionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.approvalReviewService.reject(
      requestId,
      buildApprovalActor(user),
      dto.reviewNote,
    );
    return ApiResponse.success(
      result,
      'Từ chối yêu cầu thành công',
      HttpStatus.OK,
      req.url,
    );
  }

  /**
   * Retry request FAILED sau khi nguyên nhân lỗi đã được xử lý.
   */
  @Post('requests/:requestId/retry')
  @HttpCode(HttpStatus.OK)
  @Permissions('update:approval')
  async retry(
    @Req() req: Request,
    @Param('requestId') requestId: string,
    @Body() dto: ApprovalActionDto,
    @CurrentUser() user?: UserDto,
  ) {
    const result = await this.approvalReviewService.retry(
      requestId,
      buildApprovalActor(user),
      dto.reviewNote,
    );
    const isApplied = result?.status === 'APPLIED';
    return ApiResponse.success(
      result,
      isApplied
        ? 'Thử lại yêu cầu duyệt thành công'
        : 'Thử lại yêu cầu duyệt chưa thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
