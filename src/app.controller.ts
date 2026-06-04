import { Controller, Get, HttpException, HttpStatus } from '@nestjs/common';
import { AppService } from './app.service';
import { IsPublic } from './auth/decorators/is-public.decorator';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  // Lấy lời chào mặc định từ AppService để kiểm tra trạng thái hoạt động của server
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  // Giả lập lỗi hệ thống 500 để phục vụ mục đích kiểm thử ghi nhận log lỗi lên Loki/Grafana
  @Get('break')
  @IsPublic()
  breakSomething() {
    throw new HttpException('Demo error', HttpStatus.INTERNAL_SERVER_ERROR);
  }
}
