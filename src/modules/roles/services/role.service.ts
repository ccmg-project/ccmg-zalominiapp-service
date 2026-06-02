// import { Injectable, NotFoundException } from '@nestjs/common';
// import { RoleRepository } from '../repositories/role.repository';
// import { RoleDocument } from '../schemas/role.schema';
// import { Permission } from '../../auth/enums/permission.enum';

// @Injectable()
// export class RoleService {
//   constructor(
//     private readonly roleRepository: RoleRepository,
//   ) {}

//   async findAll(): Promise<RoleDocument[]> {
//     return this.roleRepository.findAll();
//   }

//   async findOne(id: string): Promise<RoleDocument> {
//     const role = await this.roleRepository.findById(id);
//     if (!role) {
//       throw new NotFoundException('Không tìm thấy Role');
//     }
//     return role;
//   }

//   // Helper method for PermissionsGuard
//   async getPermissionsForRoles(roleNames: string[]): Promise<Permission[]> {
//     const roles = await this.roleRepository.findByNames(roleNames);
//     const permissions = roles.flatMap((role) => role.permissions);
//     return [...new Set(permissions)]; // Unique permissions
//   }
// }
