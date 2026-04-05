import { Injectable } from '@nestjs/common';
import { EssayRepository } from '../repositories/essay.repository';
import { Essay } from '../schemas/essay.schema';
import { ExamCategory } from '../../exams/schemas/exam.schema';

@Injectable()
export class EssayService {
  constructor(private readonly essayRepository: EssayRepository) {}

  async getAllEssays() {
    return this.essayRepository.findAll();
  }

  async getEssaysByCategory(category: ExamCategory) {
    return this.essayRepository.findByCategory(category);
  }

  async getEssayById(id: string) {
    return this.essayRepository.findById(id);
  }

  async createEssay(data: Partial<Essay>) {
    return this.essayRepository.create(data);
  }

  async updateEssay(id: string, data: Partial<Essay>) {
    return this.essayRepository.update(id, data);
  }

  async deleteEssay(id: string) {
    return this.essayRepository.delete(id);
  }
  
}
