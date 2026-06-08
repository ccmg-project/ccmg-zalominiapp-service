import type { UserDto } from '../../modules/auth/interfaces/auth.interface';

export interface CurrentUserEditorInfo {
  id: string;
  username: string;
  displayName: string;
}

/**
 * Chuẩn hóa thông tin người dùng từ JWT để ghi nhận người chỉnh sửa cuối cùng.
 */
export function buildCurrentUserEditorInfo(
  user?: UserDto | null,
): CurrentUserEditorInfo | null {
  if (!user?.id) return null;

  return {
    id: user.id,
    username: user.username || user.email || '',
    displayName: user.displayName || user.name || user.username || '',
  };
}
