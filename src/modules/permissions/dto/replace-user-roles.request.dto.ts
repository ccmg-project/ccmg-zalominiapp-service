import { ArrayUnique, IsArray, IsMongoId } from 'class-validator';

export class ReplaceUserRolesRequestDto {
  @IsArray()
  @ArrayUnique()
  @IsMongoId({ each: true })
  roleIds: string[];
}
