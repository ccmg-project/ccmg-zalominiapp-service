/**
 * scripts/migrate-wrong-questions.ts
 *
 * Syncs wrong questions from existing ExamHistory to WrongQuestion collection.
 */

import mongoose, { Schema, model } from 'mongoose';
import * as dotenv from 'dotenv';
dotenv.config();

// ── Schemas ──────────────────────────────────────────────────────────────────

const ExamHistorySchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User' },
  examId: { type: Schema.Types.ObjectId, ref: 'Exam' },
  answers: [{
    questionId: { type: Schema.Types.ObjectId, ref: 'Question' },
    isCorrect: Boolean
  }]
}, { collection: 'exam_histories' }); // Ensure it matches the DB collection name

const WrongQuestionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
  questionId: { type: Schema.Types.ObjectId, ref: 'Question', index: true },
  originalExamId: { type: Schema.Types.ObjectId, ref: 'Exam' },
  status: { type: String, default: 'PENDING', index: true },
  attempts: { type: Number, default: 0 }
}, { timestamps: true, collection: 'wrong_questions' });
WrongQuestionSchema.index({ userId: 1, questionId: 1 }, { unique: true });

const ExamHistoryModel = model('ExamHistory', ExamHistorySchema);
const WrongQuestionModel = model('WrongQuestion', WrongQuestionSchema);

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const mongoUrl = process.env.MONGODB_URL;
  if (!mongoUrl) {
    console.error('❌ MONGODB_URL is not set');
    process.exit(1);
  }

  console.log('🔗 Connecting to MongoDB...');
  await mongoose.connect(mongoUrl);
  console.log('✅ Connected');

  const histories = await ExamHistoryModel.find().exec();
  console.log(`📝 Found ${histories.length} histories to process`);

  let count = 0;
  for (const history of histories as any) {
    const wrongAnswers = history.answers.filter((a: any) => a.isCorrect === false);
    
    for (const answer of wrongAnswers) {
      await WrongQuestionModel.findOneAndUpdate(
        { 
          userId: history.userId, 
          questionId: answer.questionId 
        },
        { 
          $set: { 
            originalExamId: history.examId, 
            status: 'PENDING' 
          },
          $setOnInsert: { attempts: 0 }
        },
        { upsert: true }
      );
      count++;
    }
  }

  console.log(`✅ Finished! Migrated ${count} wrong question entries.`);
  await mongoose.disconnect();
}

main().catch(err => {
  console.error('❌ Error:', err);
  process.exit(1);
});
