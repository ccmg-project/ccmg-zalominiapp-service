import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Exam, ExamDocument } from '../schemas/exam.schema';
import { ExamCategory, ExamStatus } from 'src/modules/exams/public-api';

export type CourseExamProjection = {
  _id: Types.ObjectId;
  name: string;
  category: ExamCategory;
  courseId?: Types.ObjectId;
  time: number;
  status: ExamStatus;
  createdAt?: Date;
  updatedAt?: Date;
};

export type CourseExamDetailProjection = CourseExamProjection & {
  questions?: Array<{
    order: number;
    questionId: unknown;
  }>;
};

@Injectable()
export class ExamRepository {
  constructor(
    @InjectModel(Exam.name) private readonly examModel: Model<ExamDocument>,
  ) {}

  async create(createExamDto: Partial<Exam>): Promise<ExamDocument> {
    const newExam = new this.examModel(createExamDto);
    return newExam.save();
  }

  async findAll(
    category?: ExamCategory,
    status?: string,
  ): Promise<ExamDocument[]> {
    const filter: Record<string, unknown> = {};
    if (category) filter.category = category;
    if (status) filter.status = status;

    return this.examModel.find(filter).sort({ createdAt: 1 }).exec();
  }

  async findById(id: string): Promise<ExamDocument | null> {
    return this.examModel.findById(id).populate('questions.questionId').exec();
  }

  async findByCategory(
    category: ExamCategory,
    status?: string,
  ): Promise<ExamDocument[]> {
    const filter: Record<string, unknown> = { category };
    if (status) filter.status = status;

    return this.examModel.find(filter).sort({ createdAt: 1 }).exec();
  }

  async update(
    id: string,
    updateExamDto: Partial<Exam>,
  ): Promise<ExamDocument | null> {
    return this.examModel
      .findByIdAndUpdate(id, updateExamDto, { new: true })
      .exec();
  }

  async delete(id: string): Promise<ExamDocument | null> {
    return this.examModel.findByIdAndDelete(id).exec();
  }

  async findByCategoryForAdmin(
    category: ExamCategory,
  ): Promise<ExamDocument[]> {
    return this.examModel
      .find({ category })
      .sort({ updatedAt: -1 })
      .lean()
      .exec();
  }

  async findOneByCategoryAndId(
    category: ExamCategory,
    examId: string,
  ): Promise<ExamDocument | null> {
    return this.examModel.findOne({ _id: examId, category }).lean().exec();
  }

  async createAdminExam(payload: Partial<Exam>): Promise<ExamDocument> {
    return new this.examModel(payload).save();
  }

  async updateByCategoryAndId(
    category: ExamCategory,
    examId: string,
    payload: Partial<Exam>,
  ): Promise<ExamDocument | null> {
    return this.examModel
      .findOneAndUpdate(
        { _id: examId, category },
        { $set: payload },
        { new: true },
      )
      .lean()
      .exec();
  }

  async deleteByCategoryAndId(
    category: ExamCategory,
    examId: string,
  ): Promise<ExamDocument | null> {
    return this.examModel
      .findOneAndDelete({ _id: examId, category })
      .lean()
      .exec();
  }

  async existsByName(
    nameRegex: RegExp,
    category: ExamCategory,
    excludeId?: string,
  ): Promise<boolean> {
    const filter: Record<string, any> = {
      name: { $regex: nameRegex },
      category,
    };
    if (excludeId) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }

    const exists = await this.examModel.exists(filter);
    return Boolean(exists);
  }

  async findByIds(examIds: string[]): Promise<ExamDocument[]> {
    return this.examModel
      .find({ _id: { $in: examIds.map((id) => new Types.ObjectId(id)) } })
      .lean()
      .exec();
  }

  async findDistinctCourseIds(): Promise<Array<string | Types.ObjectId>> {
    return this.examModel.distinct('courseId').exec();
  }

  async existsByCourseId(courseId: string): Promise<boolean> {
    const exam = await this.examModel
      .findOne({ courseId: new Types.ObjectId(courseId) })
      .select({ _id: 1 })
      .lean()
      .exec();
    return Boolean(exam);
  }

  async findByCourseId(courseId: string): Promise<CourseExamProjection[]> {
    return this.examModel
      .find({ courseId: new Types.ObjectId(courseId) })
      .lean<CourseExamProjection[]>()
      .exec();
  }

  async findByCourseIdAndExamId(
    courseId: string,
    examId: string,
  ): Promise<CourseExamDetailProjection | null> {
    return this.examModel
      .findOne({
        _id: new Types.ObjectId(examId),
        courseId: new Types.ObjectId(courseId),
      })
      .populate('questions.questionId')
      .lean<CourseExamDetailProjection | null>()
      .exec();
  }

  async existsByQuestionId(
    questionId: string | Types.ObjectId,
  ): Promise<boolean> {
    const objectId = this.toObjectId(questionId);
    const exam = await this.examModel
      .findOne({ 'questions.questionId': objectId })
      .select({ _id: 1 })
      .lean()
      .exec();

    return Boolean(exam);
  }

  async countByQuestionIds(
    questionIds: Array<string | Types.ObjectId>,
  ): Promise<number> {
    const objectIds = questionIds.map((questionId) =>
      this.toObjectId(questionId),
    );
    return this.examModel
      .countDocuments({ 'questions.questionId': { $in: objectIds } })
      .exec();
  }

  async findQuestionUsage(questionId: string | Types.ObjectId): Promise<{
    usageCount: number;
    exams: Array<{
      id: string;
      name: string;
      category: string;
      status: string;
    }>;
  }> {
    const objectId = this.toObjectId(questionId);
    const [usageCount, exams] = await Promise.all([
      this.examModel
        .countDocuments({ 'questions.questionId': objectId })
        .exec(),
      this.examModel
        .find({ 'questions.questionId': objectId })
        .select('_id name category status')
        .lean()
        .exec(),
    ]);

    return {
      usageCount,
      exams: exams.map((exam: any) => ({
        id: String(exam._id),
        name: exam.name,
        category: exam.category,
        status: exam.status,
      })),
    };
  }

  async findUsageByQuestionIds(questionIds: string[]): Promise<
    Map<
      string,
      Array<{
        id: string;
        name: string;
        category: string;
        status: string;
      }>
    >
  > {
    const objectIds = questionIds.map((questionId) =>
      this.toObjectId(questionId),
    );
    const usageRows = await this.examModel
      .aggregate([
        { $match: { 'questions.questionId': { $in: objectIds } } },
        { $unwind: '$questions' },
        { $match: { 'questions.questionId': { $in: objectIds } } },
        {
          $group: {
            _id: '$questions.questionId',
            exams: {
              $push: {
                id: '$_id',
                name: '$name',
                category: '$category',
                status: '$status',
              },
            },
          },
        },
      ])
      .exec();

    return new Map(
      usageRows.map((row: any) => [
        String(row._id),
        (Array.isArray(row.exams) ? row.exams : []).map((exam: any) => ({
          id: String(exam.id || ''),
          name: exam.name || '',
          category: exam.category || '',
          status: exam.status || '',
        })),
      ]),
    );
  }

  async updateStatusById(
    examId: string,
    status: ExamStatus,
  ): Promise<{ matchedCount: number; modifiedCount: number }> {
    const result = await this.examModel.updateOne(
      { _id: new Types.ObjectId(examId) },
      { $set: { status } },
    );
    return {
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
    };
  }

  async findHistoryDetailWithQuestions(historyId: string, userId?: string) {
    const query: Record<string, unknown> = {
      _id: new Types.ObjectId(historyId),
    };
    if (userId) {
      query.userId = new Types.ObjectId(userId);
    }

    const history = await this.examModel.db
      .collection('exam_histories')
      .findOne(query);
    if (!history) return [];

    /**
     * Dùng snapshot trong lịch sử thi để giữ nguyên nội dung tại thời điểm nộp bài.
     */
    const details = (history.answers || []).map((answer: any) => ({
      questionId: answer.questionId,
      content: answer.questionSnapshot?.content || 'Câu hỏi đã bị xoá',
      audioKey: answer.questionSnapshot?.audioKey,
      options: answer.questionSnapshot?.options || [],
      explanation: answer.questionSnapshot?.explanation || null,
      chosenOption: answer.chosenOption,
      isCorrect: answer.isCorrect,
      isSkipped: !answer.chosenOption,
      displayOrder: answer.displayOrder,
      questionStatus: answer.questionStatus || ExamStatus.ACTIVE,
    }));

    return [
      {
        _id: history._id,
        userId: history.userId,
        examId: history.examId,
        examName: history.examName,
        type: history.type,
        category: history.category,
        score: history.score,
        totalQuestions: history.totalQuestions,
        correctQuestions: history.correctQuestions,
        isPassed: history.isPassed,
        questionOrder: history.questionOrder,
        details,
        startedAt: history.startedAt,
        submittedAt: history.submittedAt,
        timeTakenSeconds: history.timeTakenSeconds,
        examStatus: history.examStatus || ExamStatus.ACTIVE,
      },
    ];
  }

  private toObjectId(value: string | Types.ObjectId): Types.ObjectId {
    return value instanceof Types.ObjectId ? value : new Types.ObjectId(value);
  }
}
