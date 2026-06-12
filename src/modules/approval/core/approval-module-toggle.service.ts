import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ChangeModule } from '../constants/approval.constants';

@Injectable()
export class ApprovalModuleToggleService {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Kiểm tra module có cần đi qua approval hay được phép ghi trực tiếp.
   */
  isEnabledFor(module: ChangeModule): boolean {
    if (!this.configService.get<boolean>('approval.enabled')) return false;

    const modules = this.configService.get<string[]>('approval.modules') || [];
    return modules.includes(String(module).toLowerCase());
  }
}
