/**
 * scripts/sync-exam-history-status.ts
 * 
 * Script để cập nhật examStatus và questionStatus trong ExamHistory 
 * dựa trên trạng thái thực tế của Exams và Questions trong DB.
 * 
 * Chạy lệnh: npx ts-node scripts/sync-exam-history-status.ts
 */

import mongoose from 'mongoose';
import * as dotenv from 'dotenv';

dotenv.config();

async function main() {
  const mongoUrl = process.env.MONGODB_URL;
  if (!mongoUrl) {
    console.error('❌ MONGODB_URL không được tìm thấy trong file .env');
    process.exit(1);
  }

  console.log(`🔗 Đang kết nối tới MongoDB...`);
  await mongoose.connect(mongoUrl);
  console.log(`✅ Đã kết nối.`);

  const db = mongoose.connection.db;
  if (!db) {
    console.error('❌ Không thể kết nối tới Database');
    process.exit(1);
  }

  const historyCollection = db.collection('examhistories');
  const examCollection = db.collection('exams');
  const questionCollection = db.collection('questions');

  console.log('🔍 Đang lấy danh sách lịch sử thi...');
  const histories = await historyCollection.find({}).toArray();
  console.log(`📊 Tìm thấy ${histories.length} bản ghi lịch sử cần xử lý.`);

  let updatedCount = 0;

  for (const history of histories) {
    // 1. Tìm trạng thái của Exam (ép kiểu ObjectId)
    const examId = typeof history.examId === 'string' ? new mongoose.Types.ObjectId(history.examId) : history.examId;
    const exam = await examCollection.findOne({ _id: examId });
    const currentExamStatus = exam?.status || 'active';

    // 2. Duyệt qua từng câu trả lời để tìm trạng thái của Question
    const updatedAnswers: any[] = [];
    if (history.answers && Array.isArray(history.answers)) {
      for (const answer of history.answers) {
        const qId = typeof answer.questionId === 'string' ? new mongoose.Types.ObjectId(answer.questionId) : answer.questionId;
        const question = await questionCollection.findOne({ _id: qId });
        const currentQuestionStatus = question?.status || 'active';
        
        updatedAnswers.push({
          ...answer,
          questionStatus: currentQuestionStatus
        });
      }
    }

    // 3. Cập nhật lại bản ghi lịch sử
    await historyCollection.updateOne(
      { _id: history._id },
      { 
        $set: { 
          examStatus: currentExamStatus,
          answers: updatedAnswers
        } 
      }
    );

    updatedCount++;
    if (updatedCount % 20 === 0) {
      console.log(`⏳ Đã xử lý ${updatedCount}/${histories.length} bản ghi...`);
    }
  }

  console.log(`\n✨ Hoàn thành! Đã cập nhật trạng thái chính xác cho ${updatedCount} bản ghi lịch sử thi.`);
  await mongoose.disconnect();
}

main().catch(err => {
  console.error('❌ Fatal Error:', err);
  process.exit(1);
});
