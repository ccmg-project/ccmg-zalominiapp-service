import { BadRequestException, Injectable } from '@nestjs/common';
import { ChangeModule } from '../constants/approval.constants';
import { ApprovalHandler } from '../contracts/approval-handler.interface';

@Injectable()
export class ApprovalModuleRegistryService {
  private readonly handlers = new Map<ChangeModule, ApprovalHandler>();

  /**
   * Đăng ký handler của từng module nghiệp vụ vào approval core.
   */
  register(handler: ApprovalHandler): void {
    this.handlers.set(handler.module, handler);
  }

  /**
   * Lấy handler theo module và báo lỗi rõ nếu module chưa sẵn sàng.
   */
  get(module: ChangeModule): ApprovalHandler {
    const handler = this.handlers.get(module);
    if (!handler) {
      throw new BadRequestException(
        `Module ${module} chưa được cấu hình approval handler.`,
      );
    }

    return handler;
  }

  getReadyModules(): ChangeModule[] {
    return Array.from(this.handlers.keys());
  }
}
