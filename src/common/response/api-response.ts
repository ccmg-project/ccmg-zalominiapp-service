// src/common/response/api-response.ts

export interface ApiResponseShape<T = null> {
  statusCode: number;
  success: boolean;
  data: T | null;
  message: string;
  timestamp: string;
  path: string;
}

export class ApiResponse {
  static success<T>(
    data: T,
    message = 'OK',
    statusCode = 200,
    path = '',
  ): ApiResponseShape<T> {
    return {
      statusCode,
      success: true,
      data,
      message,
      timestamp: new Date().toISOString(),
      path,
    };
  }

  static error(
    statusCode: number,
    message: string,
    path = '',
  ): ApiResponseShape<null> {
    return {
      statusCode,
      success: false,
      data: null,
      message,
      timestamp: new Date().toISOString(),
      path,
    };
  }
}