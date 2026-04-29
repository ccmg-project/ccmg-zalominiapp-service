  /**
 * scripts/migrate-old-exam-history.ts
 * 
 * Script để chuyển đổi dữ liệu lịch sử thi cũ sang định dạng Document mới.
 * Cách dùng: 
 * 1. Lưu dữ liệu cũ vào file `scripts/old-data.json` (dạng mảng các object).
 * 2. Chạy lệnh: npx ts-node scripts/migrate-old-exam-history.ts
 */

import mongoose, { Schema, model, Types } from 'mongoose';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config();

// ── Schemas (Tái định nghĩa đơn giản để script chạy độc lập) ──────────────────

const QuestionSchema = new Schema({
  content: String,
  options: [{ key: String, text: String, isCorrect: Boolean }],
  explanation: String,
});

const ExamHistorySchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  examId: { type: Schema.Types.ObjectId, ref: 'Exam', index: true },
  score: Number,
  totalQuestions: Number,
  correctQuestions: Number,
  isPassed: { type: Boolean, default: false },
  answers: [{
    questionId: { type: Schema.Types.ObjectId, ref: 'Question' },
    chosenOption: String,
    isCorrect: Boolean,
    displayOrder: [String],
    questionSnapshot: {
      content: String,
      options: [{ key: String, text: String, isCorrect: Boolean }],
      explanation: String,
    }
  }],
  startedAt: Date,
  submittedAt: Date,
  timeTakenSeconds: Number,
  questionOrder: [{ type: Schema.Types.ObjectId, ref: 'Question' }]
}, { timestamps: true });

const QuestionModel = model('Question', QuestionSchema);
const ExamHistoryModel = model('ExamHistory', ExamHistorySchema);

// ── Main Logic ───────────────────────────────────────────────────────────────

async function main() {
  const mongoUrl = process.env.MONGODB_URL;
  if (!mongoUrl) {
    console.error('❌ MONGODB_URL không được tìm thấy trong file .env');
    process.exit(1);
  }

  console.log(`🔗 Đang kết nối tới MongoDB...`);
  await mongoose.connect(mongoUrl);
  console.log(`✅ Đã kết nối.`);

  // 1. Tìm tất cả các bản ghi chưa có trường 'timeTakenSeconds' hoặc 'answers.questionSnapshot'
  // Đây là dấu hiệu của dữ liệu cũ
  const records = await ExamHistoryModel.find({
    $or: [
      { timeTakenSeconds: { $exists: false } },
      { 'answers.questionSnapshot': { $exists: false } }
    ]
  }).exec();

  if (records.length === 0) {
    console.log('✨ Không tìm thấy bản ghi cũ nào cần migrate.');
    await mongoose.disconnect();
    return;
  }

  console.log(`🚀 Bắt đầu migrate ${records.length} bản ghi trực tiếp từ database...`);

  let successCount = 0;
  let errorCount = 0;

  for (const doc of records as any) {
    try {
      // 2. Lấy danh sách questionId để fetch snapshot
      const questionIds = doc.answers.map((a: any) => a.questionId);
      const dbQuestions = await QuestionModel.find({ _id: { $in: questionIds } }).lean();
      const questionMap = new Map(dbQuestions.map((q: any) => [q._id.toString(), q]));

      // 3. Map câu trả lời và tạo Snapshot
      const enrichedAnswers = doc.answers.map((ans: any) => {
        const qId = ans.questionId.toString();
        const dbQ = questionMap.get(qId) as any;

        // Nếu đã có snapshot rồi thì giữ nguyên, nếu chưa thì mới tạo
        if (ans.questionSnapshot && ans.questionSnapshot.content) {
          return ans;
        }

        return {
          questionId: ans.questionId,
          chosenOption: ans.chosenOption || '',
          isCorrect: ans.isCorrect,
          displayOrder: ans.displayOrder || [],
          questionSnapshot: dbQ ? {
            content: dbQ.content,
            options: dbQ.options.map((o: any) => ({
              key: o.key,
              text: o.text,
              isCorrect: o.isCorrect
            })),
            explanation: dbQ.explanation
          } : {
            content: "Câu hỏi đã bị xóa hoặc không tìm thấy",
            options: [],
            explanation: ""
          }
        };
      });

      // 4. Tính toán các trường bổ sung
      const startedAt = doc.startedAt || doc.createdAt;
      const submittedAt = doc.submittedAt || doc.updatedAt;
      const timeTakenSeconds = doc.timeTakenSeconds || Math.floor((new Date(submittedAt).getTime() - new Date(startedAt).getTime()) / 1000);
      const isPassed = doc.isPassed !== undefined ? doc.isPassed : doc.score >= 70;

      // 5. Cập nhật trực tiếp bản ghi
      await ExamHistoryModel.updateOne(
        { _id: doc._id },
        {
          $set: {
            answers: enrichedAnswers,
            timeTakenSeconds: timeTakenSeconds > 0 ? timeTakenSeconds : 0,
            isPassed,
            questionOrder: doc.questionOrder && doc.questionOrder.length > 0 ? doc.questionOrder : questionIds,
            startedAt: startedAt,
            submittedAt: submittedAt
          }
        }
      );

      successCount++;
      if (successCount % 10 === 0) console.log(`... Đã xử lý ${successCount} bản ghi`);
    } catch (err) {
      errorCount++;
      console.error(`❌ Lỗi khi migrate record ${doc._id}:`, err.message);
    }
  }

  console.log(`\n完成! (Finished)`);
  console.log(`Successfully migrated: ${successCount}`);
  console.log(`Errors: ${errorCount}`);

  await mongoose.disconnect();
}

main().catch(err => {
  console.error('❌ Fatal Error:', err);
  process.exit(1);
});
