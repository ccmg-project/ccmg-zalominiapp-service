import { Injectable, NotFoundException } from '@nestjs/common';
import { RoleRepository } from '../repositories/role.repository';
import { RoleDocument } from '../schemas/role.schema';

@Injectable()
export class RoleService {
  constructor(private readonly roleRepository: RoleRepository) {}

  async findAll(): Promise<RoleDocument[]> {
    return this.roleRepository.findAll();
  }

  async findOne(id: string): Promise<RoleDocument> {
    const role = await this.roleRepository.findById(id);
    if (!role) {
      throw new NotFoundException('Không tìm thấy role.');
    }

    return role;
  }

  async findByName(name: string): Promise<RoleDocument> {
    const role = await this.roleRepository.findByName(
      name.trim().toLowerCase(),
    );
    if (!role) {
      throw new NotFoundException('Không tìm thấy role.');
    }

    return role;
  }
}
