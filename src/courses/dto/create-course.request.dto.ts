import { IsString, IsNotEmpty, IsUrl } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateCourseRequestDto {
  @ApiProperty({
    description: 'The name of the course',
    example: 'React Advanced',
    required: true,
  })
  @IsString()
  @IsNotEmpty()
  name: string;

  @ApiProperty({
    description: 'The description of the course',
    example: 'Advanced React principles',
    required: true,
  })
  @IsString()
  @IsNotEmpty()
  description: string;

  @ApiProperty({
    description: 'The thumbnail URL representing the course',
    example: 'https://example.com/react.png',
    required: true,
  })
  @IsString()
  @IsUrl()
  @IsNotEmpty()
  thumbnail: string;
}
