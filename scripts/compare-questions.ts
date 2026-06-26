/**
 * compare-questions.ts
 *
 * So sánh danh sách câu hỏi trắc nghiệm giữa môi trường Dev và Production.
 * Xuất kết quả so sánh ra file compare_report.json.
 * Chạy: npx ts-node scripts/compare-questions.ts
 */
import mongoose, { Schema } from 'mongoose';
import * as dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';

dotenv.config();

// ─── Logger ──────────────────────────────────────────────────────────────────

const log = {
  info: (msg: string) => console.log(`  [INFO]  ${msg}`),
  ok: (msg: string) => console.log(`  [OK]    ${msg}`),
  warn: (msg: string) => console.log(`  [WARN]  ${msg}`),
  error: (msg: string) => console.error(`  [ERROR] ${msg}`),
  section: (msg: string) =>
    console.log(`\n${'─'.repeat(60)}\n  ${msg}\n${'─'.repeat(60)}`),
};

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const devUrl = process.env.MONGODB_URL;
  let prodUrl = process.env.PRODUCTION_MONGODB_URI;
  const prodDbName = process.env.PRODUCTION_MONGODB_DB_NAME;

  if (!devUrl || !prodUrl) {
    log.error('Biến môi trường MONGODB_URL hoặc PRODUCTION_MONGODB_URI chưa được set.');
    process.exit(1);
  }

  // Ép Mongoose trỏ đúng vào database thực tế trên Production (app-ccmg-v2) nếu có config DB Name
  if (prodDbName) {
    prodUrl = prodUrl.replace(/\/[^\/?]+(\?|$)/, `/${prodDbName}$1`);
  }

  log.section('So Sánh Dữ Liệu Câu Hỏi (Dev vs Prod)');
  log.info('Đang kết nối tới các cơ sở dữ liệu...');

  let devConn: mongoose.Connection | null = null;
  let prodConn: mongoose.Connection | null = null;

  try {
    devConn = mongoose.createConnection(devUrl);
    prodConn = mongoose.createConnection(prodUrl);
    log.ok('Kết nối thành công.');

    // 1. Định nghĩa Model (Inline để tránh phụ thuộc vào source code chính)
    const QuestionSchema = new Schema({}, { strict: false });
    const DevQuestionModel = devConn.model('Question', QuestionSchema, 'questions');
    const ProdQuestionModel = prodConn.model('Question', QuestionSchema, 'questions');

    interface IQuestion {
      _id: any;
      category?: string;
      topicNumber?: number;
      content?: string;
      status?: string;
      [key: string]: any;
    }

    // 2. Tải danh sách
    log.info('Đang tải danh sách câu hỏi (chỉ lấy trạng thái active)...');
    const devQuestions = await DevQuestionModel.find({ status: 'active' }).lean() as IQuestion[];
    const prodQuestions = await ProdQuestionModel.find({ status: 'active' }).lean() as IQuestion[];

    log.ok(`Số câu hỏi (Active) - DEV: ${devQuestions.length}`);
    log.ok(`Số câu hỏi (Active) - PROD: ${prodQuestions.length}`);

    // 3. Xử lý logic so sánh
    const devMap = new Map(devQuestions.map(q => [String(q._id), q]));
    const prodMap = new Map(prodQuestions.map(q => [String(q._id), q]));

    const missingInProd: any[] = [];
    const missingInDev: any[] = [];
    const differentContent: any[] = [];

    // Kiểm tra câu hỏi có ở DEV nhưng không có ở PROD hoặc nội dung khác nhau
    for (const [id, devQ] of devMap.entries()) {
      if (!prodMap.has(id)) {
        missingInProd.push({ 
            id, 
            category: devQ.category,
            topicNumber: devQ.topicNumber,
            content: String(devQ.content || '').substring(0, 50) + '...'
        });
      } else {
        const prodQ = prodMap.get(id);
        if (prodQ && devQ.content !== prodQ.content) {
          differentContent.push({ 
            id, 
            devContent: devQ.content, 
            prodContent: prodQ.content 
          });
        }
      }
    }

    // Kiểm tra câu hỏi có ở PROD nhưng không có ở DEV
    for (const [id, prodQ] of prodMap.entries()) {
      if (!devMap.has(id)) {
        missingInDev.push({ 
            id, 
            category: prodQ.category,
            topicNumber: prodQ.topicNumber,
            content: String(prodQ.content || '').substring(0, 50) + '...'
        });
      }
    }

    // 4. Xuất báo cáo
    const report = {
      summary: {
        devActiveCount: devQuestions.length,
        prodActiveCount: prodQuestions.length,
        missingInProdCount: missingInProd.length,
        missingInDevCount: missingInDev.length,
        differentContentCount: differentContent.length
      },
      missingInProd,
      missingInDev,
      differentContent
    };

    const outputPath = path.resolve(process.cwd(), 'compare_report.json');
    fs.writeFileSync(outputPath, JSON.stringify(report, null, 2));

    log.section('Kết Quả');
    log.ok(`Đã xuất báo cáo so sánh ra file: ${outputPath}`);
    log.info('Hoàn tất quá trình so sánh.');

  } catch (err) {
    log.error('Đã xảy ra lỗi trong quá trình thực thi:');
    console.error(err);
    process.exit(1);
  } finally {
    if (devConn) await devConn.close();
    if (prodConn) await prodConn.close();
    log.info('Đã đóng kết nối MongoDB.\n');
  }
}

main().catch((err) => {
  log.error(`[FATAL] ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
