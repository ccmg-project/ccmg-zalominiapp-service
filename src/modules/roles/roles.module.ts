import { Module, Global } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Role, RoleSchema } from './schemas/role.schema';
import { RoleRepository } from './repositories/role.repository';
import { RoleService } from './services/role.service';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Role.name, schema: RoleSchema }]),
  ],
  providers: [RoleRepository, RoleService],
  controllers: [],
  exports: [MongooseModule, RoleRepository, RoleService],
})
export class RolesModule {}
