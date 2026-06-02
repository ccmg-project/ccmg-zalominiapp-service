import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './schemas/user.schema';
import { UserRepository } from './repositories/user.repository';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { UserRoleModule } from 'src/modules/user-roles/user-role.module';
import { PermissionModule } from 'src/modules/permissions/permission.module';
import { RolesModule } from 'src/modules/roles/roles.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    UserRoleModule,
    PermissionModule,
    RolesModule,
  ],
  controllers: [UserController],
  providers: [UserRepository, UserService],
  exports: [MongooseModule, UserService, UserRepository],
})
export class UserModule { }
