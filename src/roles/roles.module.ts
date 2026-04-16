import { Module, Global, forwardRef } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Role, RoleSchema } from './schemas/role.schema';
import { RoleRepository } from './repositories/role.repository';
// import { RoleService } from './services/role.service';
// import { RolesController } from './roles.controller';
// import { AuthModule } from '../auth/auth.module';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Role.name, schema: RoleSchema }]),
    // forwardRef(() => AuthModule),
  ],
  providers: [RoleRepository],
  controllers: [],
  exports: [MongooseModule, RoleRepository],
})
export class RolesModule {}
