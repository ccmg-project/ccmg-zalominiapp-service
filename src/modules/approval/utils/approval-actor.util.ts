import { BadRequestException } from '@nestjs/common';
import type { UserDto } from '../../auth/interfaces/auth.interface';
import { ApprovalActor } from '../contracts/approval-handler.interface';

export type ApprovalUserSource = UserDto & { roles?: string[] };

/**
 * Chuẩn hóa user từ JWT thành actor dùng cho approval audit.
 */
export function buildApprovalActor(user?: UserDto | null): ApprovalActor {
  const source = (user || {}) as ApprovalUserSource;
  const id = String(source.id || '').trim();
  const username = String(source.username || source.email || '').trim();
  if (!id || !username) {
    throw new BadRequestException('Thiếu thông tin người thao tác approval.');
  }

  return {
    id,
    username,
    displayName: String(source.displayName || source.name || username).trim(),
    roles: Array.isArray(source.roles) ? source.roles : [],
  };
}
