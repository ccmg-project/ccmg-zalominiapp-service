/**
 * scripts/migrate-and-sync-exam-history.ts
 * 
 * Script gộp:
 * 1. Migrate dữ liệu cũ: thêm timeTakenSeconds, isPassed, questionSnapshot.
 * 2. Sync trạng thái: cập nhật examStatus và questionStatus.
 * 
 * Áp dụng tối ưu: BulkWrite, Caching, Cursor để tránh tràn RAM.
 * 
 * Chạy lệnh: npx ts-node scripts/migrate-and-sync-exam-history.ts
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

  const historyCollection = db.collection('exam_histories');
  const examCollection = db.collection('exams');
  const questionCollection = db.collection('questions');

  console.log('🔍 Đang đếm số lượng bản ghi lịch sử thi...');
  const totalRecords = await historyCollection.countDocuments({});
  console.log(`📊 Tìm thấy ${totalRecords} bản ghi lịch sử cần xử lý.`);

  let updatedCount = 0;
  let errorCount = 0;

  // Caching
  const examCache = new Map<string, any>();
  const questionCache = new Map<string, any>();
  
  const bulkOps: any[] = [];
  const BATCH_SIZE = 500;

  // Sử dụng cursor để đọc từng dòng, tránh lỗi Out of Memory (tràn RAM)
  const cursor = historyCollection.find({});

  for await (const history of cursor) {
    try {
      // --- 1. Lấy trạng thái Exam ---
      let examIdStr = '';
      if (history.examId) {
        examIdStr = typeof history.examId === 'string' ? history.examId : history.examId.toString();
      }
      
      let currentExamStatus = 'inactive';
      if (examIdStr) {
        if (examCache.has(examIdStr)) {
          currentExamStatus = examCache.get(examIdStr).status;
        } else {
          const examIdObj = typeof history.examId === 'string' ? new mongoose.Types.ObjectId(history.examId) : history.examId;
          const exam = await examCollection.findOne({ _id: examIdObj }, { projection: { status: 1 } });
          currentExamStatus = exam?.status || 'inactive';
          examCache.set(examIdStr, { status: currentExamStatus });
        }
      }

      // --- 2. Xử lý Answers (Snapshot + Status) ---
      const enrichedAnswers: any[] = [];
      const questionIds: any[] = [];

      if (history.answers && Array.isArray(history.answers)) {
        for (const answer of history.answers) {
          if (!answer.questionId) {
            enrichedAnswers.push(answer);
            continue; // Bỏ qua nếu dữ liệu lỗi không có questionId
          }

          const qIdObj = typeof answer.questionId === 'string' ? new mongoose.Types.ObjectId(answer.questionId) : answer.questionId;
          const qIdStr = qIdObj.toString();
          questionIds.push(qIdObj);

          let dbQ: any = null;
          if (questionCache.has(qIdStr)) {
            dbQ = questionCache.get(qIdStr);
          } else {
            // Lấy cả status và các trường cần cho snapshot
            dbQ = await questionCollection.findOne(
              { _id: qIdObj }, 
              { projection: { status: 1, content: 1, options: 1, explanation: 1 } }
            );
            // Cache lại kể cả khi không tìm thấy (để lần sau khỏi query lại cái ID hỏng này)
            questionCache.set(qIdStr, dbQ);
          }

          const currentQuestionStatus = dbQ?.status || 'inactive';

          // Tạo/giữ nguyên questionSnapshot
          let questionSnapshot = answer.questionSnapshot;
          if (!questionSnapshot || !questionSnapshot.content) {
            questionSnapshot = dbQ ? {
              content: dbQ.content,
              options: Array.isArray(dbQ.options) ? dbQ.options.map((o: any) => ({
                key: o.key,
                text: o.text,
                isCorrect: o.isCorrect
              })) : [],
              explanation: dbQ.explanation || ''
            } : {
              content: "Câu hỏi đã bị xóa hoặc không tìm thấy",
              options: [],
              explanation: ""
            };
          }

          // Cập nhật lại answer
          enrichedAnswers.push({
            ...answer,
            questionStatus: currentQuestionStatus,
            questionSnapshot: questionSnapshot
          });
        }
      }

      // --- 3. Tính toán các trường thiếu ở bản ghi cũ ---
      const startedAt = history.startedAt || history.createdAt;
      const submittedAt = history.submittedAt || history.updatedAt;
      
      let timeTakenSeconds = history.timeTakenSeconds;
      if (timeTakenSeconds === undefined && startedAt && submittedAt) {
        timeTakenSeconds = Math.floor((new Date(submittedAt).getTime() - new Date(startedAt).getTime()) / 1000);
      }
      
      const isPassed = history.isPassed !== undefined ? history.isPassed : (history.score >= 70);

      // --- 4. Tạo lệnh Update đẩy vào mảng ---
      bulkOps.push({
        updateOne: {
          filter: { _id: history._id },
          update: {
            $set: {
              examStatus: currentExamStatus,
              answers: enrichedAnswers,
              timeTakenSeconds: timeTakenSeconds > 0 ? timeTakenSeconds : 0,
              isPassed: isPassed,
              questionOrder: history.questionOrder && history.questionOrder.length > 0 ? history.questionOrder : questionIds,
              startedAt: startedAt,
              submittedAt: submittedAt
            }
          }
        }
      });

      updatedCount++;

      // --- 5. Thực thi BulkWrite ---
      if (bulkOps.length >= BATCH_SIZE) {
        await historyCollection.bulkWrite(bulkOps);
        bulkOps.length = 0;
        console.log(`⏳ Đã xử lý ${updatedCount}/${totalRecords} bản ghi...`);
      }

    } catch (error) {
      errorCount++;
      console.error(`❌ Lỗi khi xử lý bản ghi lịch sử ID: ${history._id}`, error);
      continue;
    }
  }

  // Thực thi nốt batch cuối
  if (bulkOps.length > 0) {
    await historyCollection.bulkWrite(bulkOps);
    console.log(`⏳ Đã xử lý ${updatedCount}/${totalRecords} bản ghi...`);
  }

  console.log(`\n✨ Hoàn thành toàn bộ!`);
  console.log(`✅ Cập nhật thành công: ${updatedCount} bản ghi.`);
  console.log(`❌ Số bản ghi lỗi: ${errorCount}`);
  
  await mongoose.disconnect();
}

main().catch(err => {
  console.error('❌ Fatal Error:', err);
  process.exit(1);
});
