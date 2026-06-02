import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class SubmitAnswerDto {
  @ApiProperty({
    example: 'A',
    description: 'Mã của đáp án người dùng chọn (A, B, C, D...)',
    required: true,
  })
  @IsNotEmpty({ message: 'Đáp án không được để trống' })
  @IsString({ message: 'Đáp án phải là chuỗi ký tự' })
  chosenOption: string;
}
