import { Injectable } from '@nestjs/common';
import { ExamRepository } from '../repositories/exam.repository';
import { CreateExamDto } from '../dto/create-exam.dto';
import { UpdateExamDto } from '../dto/update-exam.dto';
import { ExamCategory } from '../schemas/exam.schema';
import { Types } from 'mongoose';

@Injectable()
export class ExamService {
  constructor(private readonly examRepository: ExamRepository) {}

  create(createExamDto: CreateExamDto) {
    const examData = {
      ...createExamDto,
      questions: createExamDto.questions.map((q) => ({
        order: q.order,
        questionId: new Types.ObjectId(q.questionId),
      })),
    };
    return this.examRepository.create(examData);
  }

  findAll() {
    return this.examRepository.findAll();
  }

  findByCategory(category: ExamCategory) {
    return this.examRepository.findByCategory(category);
  }

  findOne(id: string) {
    return this.examRepository.findById(id);
  }

  update(id: string, updateExamDto: UpdateExamDto) {
    const updateData: any = { ...updateExamDto };

    if (updateExamDto.questions) {
      updateData.questions = updateExamDto.questions.map((q) => ({
        order: q.order,
        questionId: new Types.ObjectId(q.questionId),
      }));
    }

    return this.examRepository.update(id, updateData);
  }

  remove(id: string) {
    return this.examRepository.delete(id);
  }
}
