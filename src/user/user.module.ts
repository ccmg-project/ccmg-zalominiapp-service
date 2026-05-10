import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './schemas/user.schema';
import { UserRepository } from './repositories/user.repository';
import { UserService } from './user.service';
import { UserRoleModule } from 'src/user-roles/user-role.module';
import { PermissionModule } from 'src/permissions/permission.module';
import { RolesModule } from 'src/roles/roles.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    UserRoleModule,
    PermissionModule,
    RolesModule,
  ],
  providers: [UserRepository, UserService],
  exports: [MongooseModule, UserService, UserRepository],
})
export class UserModule {}
