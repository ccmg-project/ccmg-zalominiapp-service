import {
  IsString,
  IsNotEmpty,
  IsBoolean,
  ValidateNested,
  IsOptional,
} from 'class-validator';
import { Type } from 'class-transformer';

// Thông tin giấy tờ tùy thân
class IdentityDto {
  @IsString()
  @IsNotEmpty()
  number: string;

  @IsString()
  @IsNotEmpty()
  issuedDate: string;

  @IsString()
  @IsNotEmpty()
  issuedPlace: string;
}

// Trình độ chuyên môn
class EducationDto {
  @IsString()
  @IsOptional()
  description: string;
}

export class GeneratePdfDto {
  @IsString()
  @IsNotEmpty()
  templateId: string;

  @IsString()
  @IsNotEmpty()
  version: string;

  @IsString()
  @IsNotEmpty()
  day: string;

  @IsString()
  @IsNotEmpty()
  month: string;

  @IsString()
  @IsNotEmpty()
  year: string;

  @IsString()
  @IsNotEmpty()
  sendTo: string;

  @IsString()
  @IsNotEmpty()
  fullName: string;

  @IsString()
  @IsNotEmpty()
  dateOfBirth: string;

  @IsString()
  @IsNotEmpty()
  placeOfBirth: string;

  @IsString()
  @IsNotEmpty()
  nationality: string;

  @ValidateNested()
  @Type(() => IdentityDto)
  identity: IdentityDto;

  @IsString()
  @IsNotEmpty()
  permanentAddress: string;

  @IsString()
  @IsNotEmpty()
  phoneNumber: string;

  @ValidateNested()
  @Type(() => EducationDto)
  education: EducationDto;

  @IsBoolean()
  agreementConfirmed: boolean;

  @IsString()
  @IsNotEmpty()
  signatureName: string;
}
