// src/auth/dto/login-request.dto.ts
export class LoginRequestDto {
  accessToken: string;
  phoneToken?: string;
  userInfo?: {
    zaloId: string;
    name: string;
    avatar: string;
  };
}

// src/auth/interfaces/auth-response.interface.ts
export interface IAuthResponse {
  user: any;
  backendToken: string;
}
