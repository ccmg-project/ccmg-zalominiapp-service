import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from './schemas/user.schema';
import { UserRepository } from './repositories/user.repository';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { UserRoleModule } from 'src/modules/user-roles/public-api';
import { PermissionModule } from 'src/modules/permissions/public-api';
import { RolesModule } from 'src/modules/roles/public-api';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
    MongooseModule.forFeature([{ name: 'AdminUser', schema: UserSchema, collection: 'users' }], 'admin_users_db'),
    UserRoleModule,
    PermissionModule,
    RolesModule,
  ],
  controllers: [UserController],
  providers: [UserRepository, UserService],
  exports: [MongooseModule, UserService, UserRepository],
})
export class UserModule {}
