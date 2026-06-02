import {
  Controller,
  Post,
  Body,
  HttpStatus,
  HttpCode,
  Req,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RegistrationService } from './services/registration.service';
import { GeneratePdfDto } from './dto/registration-form-data.dto';
import { ApiResponse } from 'src/common/response/api-response';
import { Permissions } from 'src/modules/permissions/decorators/permission.decorator';
import { type Request } from 'express';

@ApiTags('Registration Forms')
@ApiBearerAuth()
@Controller('v1/registration')
export class RegistrationController {
  constructor(private readonly registrationService: RegistrationService) { }

  @Post('generate-pdf')
  @Permissions('create:registration')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Tạo file PDF phiếu đăng ký dự thi sát hạch' })
  async generatePdf(@Req() req: Request, @Body() body: GeneratePdfDto) {
    const url = await this.registrationService.generateAndUploadPdf(body);
    return ApiResponse.success(
      { url },
      'Tạo file PDF thành công',
      HttpStatus.OK,
      req.url,
    );
  }
}
