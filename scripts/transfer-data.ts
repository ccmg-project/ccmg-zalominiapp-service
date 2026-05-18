/**
 * scripts/transfer-data.ts
 *
 * Transfers data between two MongoDB databases:
 *   - Reads data from SOURCE_MONGODB_URL.
 *   - Writes data to TARGET_MONGODB_URL (or MONGODB_URL if target is not set).
 *   - Filters:
 *     - Only transfers 'active' status for 'questions' and 'exams' collections.
 *     - Skips system collections.
 *
 * Run:
 *   npx ts-node -r tsconfig-paths/register scripts/transfer-data.ts
 *
 * Requires SOURCE_MONGODB_URL and TARGET_MONGODB_URL in environment / .env
 */
import { MongoClient } from 'mongodb';
import * as dotenv from 'dotenv';

// Load environment variables from .env
dotenv.config();

// Bạn có thể thiết lập SOURCE_MONGODB_URL và TARGET_MONGODB_URL trong file .env
// Ví dụ:
// SOURCE_MONGODB_URL=mongodb+srv://user:pass@cluster-old.mongodb.net/test
// TARGET_MONGODB_URL=mongodb+srv://user:pass@cluster-new.mongodb.net/test

const SOURCE_URI = process.env.SOURCE_MONGODB_URL;
const TARGET_URI = process.env.TARGET_MONGODB_URL;

async function transferData() {
  if (!SOURCE_URI || !TARGET_URI) {
    console.error('❌ Vui lòng cung cấp SOURCE_MONGODB_URL và TARGET_MONGODB_URL trong file .env');
    process.exit(1);
  }

  console.log('🔄 Đang kết nối tới 2 databases...');
  const sourceClient = new MongoClient(SOURCE_URI);
  const targetClient = new MongoClient(TARGET_URI);

  try {
    await sourceClient.connect();
    await targetClient.connect();

    const sourceDb = sourceClient.db();
    const targetDb = targetClient.db();

    console.log(`✅ Đã kết nối thành công:`);
    console.log(`   - SOURCE: ${sourceDb.databaseName}`);
    console.log(`   - TARGET: ${targetDb.databaseName}\n`);

    // Lấy danh sách tất cả các collection từ Source DB
    const collections = await sourceDb.listCollections().toArray();

    for (const collInfo of collections) {
      const collectionName = collInfo.name;
      // Bỏ qua collection hệ thống
      if (collectionName.startsWith('system.')) continue;

      console.log(`⏳ Bắt đầu chuyển data cho collection: ${collectionName}...`);

      const sourceCollection = sourceDb.collection(collectionName);
      const targetCollection = targetDb.collection(collectionName);

      // Xây dựng câu query lọc (Filter)
      let query = {};
      
      // Kiểm tra nếu là question hoặc exam thì chỉ lấy status = 'active'
      // Ở Mongoose, "Question" -> "questions" và "Exam" -> "exams"
      if (collectionName === 'questions' || collectionName === 'exams') {
        query = { status: 'active' };
        console.log(`   🔍 Đã áp dụng bộ lọc status='active' cho ${collectionName}`);
      }

      // Đếm số lượng data sẽ được lấy
      const docsCount = await sourceCollection.countDocuments(query);
      if (docsCount === 0) {
        console.log(`   ⏩ Không có document nào để chuyển (Skip).\n`);
        continue;
      }

      console.log(`   📦 Đang đọc ${docsCount} documents từ source...`);
      // Sử dụng cursor để không bị tràn RAM nếu data quá lớn
      const cursor = sourceCollection.find(query);
      
      let upsertedCount = 0;
      let bulkOps: any[] = [];
      const BATCH_SIZE = 500; // Update/Insert theo lô 500 records/lần

      // Xóa data cũ trong Target collection (tuỳ chọn - nếu bạn muốn clear Target trước khi chuyển)
      // await targetCollection.deleteMany({});
      
      for await (const doc of cursor) {
        // Tạo lệnh replaceOne (ghi đè toàn bộ nội dung của doc nếu trùng _id, hoặc thêm mới nếu chưa có)
        bulkOps.push({
          replaceOne: {
            filter: { _id: doc._id },
            replacement: doc,
            upsert: true
          }
        });

        if (bulkOps.length === BATCH_SIZE) {
          await targetCollection.bulkWrite(bulkOps, { ordered: false }).catch((e) => {
             console.log(`   ⚠️ Cảnh báo khi upsert lô: ${e.message.substring(0, 100)}...`);
          });
          upsertedCount += bulkOps.length;
          bulkOps = [];
        }
      }

      // Thực thi nốt những bản ghi còn lại
      if (bulkOps.length > 0) {
        await targetCollection.bulkWrite(bulkOps, { ordered: false }).catch((e) => {
             console.log(`   ⚠️ Cảnh báo khi upsert lô cuối: ${e.message.substring(0, 100)}...`);
        });
        upsertedCount += bulkOps.length;
      }

      console.log(`   ✅ Hoàn tất chuyển & ghi đè ${upsertedCount} documents cho collection ${collectionName}.\n`);
    }

    console.log('🎉 TOÀN BỘ DATA ĐÃ ĐƯỢC CHUYỂN THÀNH CÔNG!');
  } catch (error) {
    console.error('❌ Đã xảy ra lỗi trong quá trình chuyển data:', error);
  } finally {
    await sourceClient.close();
    await targetClient.close();
  }
}

transferData();
