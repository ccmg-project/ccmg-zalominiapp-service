import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UserRole, UserRoleSchema } from './schemas/user-role.schema';
import { UserRoleRepository } from './repositories/user-role.repository';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: UserRole.name, schema: UserRoleSchema },
    ]),
  ],
  providers: [UserRoleRepository],
  exports: [MongooseModule, UserRoleRepository],
})
export class UserRoleModule {}
