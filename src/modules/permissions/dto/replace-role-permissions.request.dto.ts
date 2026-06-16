import { ArrayUnique, IsArray, IsString } from 'class-validator';

export class ReplaceRolePermissionsRequestDto {
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  permissionKeys: string[];
}
