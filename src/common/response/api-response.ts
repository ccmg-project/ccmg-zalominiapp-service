export interface ApiResponseShape<T> {
  statusCode: number;
  success: boolean;
  data: T | null;
  meta?: any; // Thêm trường meta để chứa phân trang
  message: string;
  timestamp: string;
  path: string;
}

export class ApiResponse {
  static success<T>(
    data: T,
    message: string,
    statusCode: number = 200,
    path: string = '',
    meta?: any, // Nhận thêm meta
  ): ApiResponseShape<T> {
    return {
      statusCode,
      success: true,
      data,
      meta, // Gán vào kết quả trả về
      message,
      timestamp: new Date().toISOString(),
      path,
    };
  }

  static error(
    statusCode: number,
    message: string,
    path: string = '',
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
