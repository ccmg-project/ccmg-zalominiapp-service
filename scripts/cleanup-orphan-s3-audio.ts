/**
 * Scans the database (questions and exam_histories) to find all valid audio keys.
 * Compares them against all files in S3 under `voice2/` and deletes any orphan files not found in DB.
 *
 * Dry run (Print stats and sample orphans without deleting):
 *   npm run db:cleanup-orphan-s3-audio
 *
 * Apply (Actually delete the orphans from S3):
 *   npm run db:cleanup-orphan-s3-audio:apply
 */
import { MongoClient } from 'mongodb';
import { S3Client, ListObjectsV2Command, DeleteObjectsCommand } from '@aws-sdk/client-s3';
import * as dotenv from 'dotenv';

dotenv.config();

const BATCH_DELETE_SIZE = 1000; // S3 supports deleting up to 1000 objects per request

async function cleanupOrphanS3Audio() {
  const uri = process.env.MONGODB_URL;
  if (!uri) throw new Error('MONGODB_URL is required');

  const bucketName = process.env.AWS_S3_BUCKET || '';
  if (!bucketName) throw new Error('AWS_S3_BUCKET is required');

  const isDryRun = !process.argv.includes('--apply');

  const s3Client = new S3Client({
    region: process.env.AWS_REGION || 'ap-southeast-2',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    },
  });

  const client = new MongoClient(uri);

  try {
    await client.connect();
    console.log(`Connected to MongoDB. Mode: ${isDryRun ? 'DRY-RUN (Không xóa thật)' : 'APPLY (Xóa thật)'}`);

    const usedKeys = new Set<string>();

    // 1. Thu thập tất cả các key đang được sử dụng trong bảng questions
    console.log('Đang quét bảng questions...');
    const questions = await client.db().collection('questions').find({}).toArray();
    for (const q of questions) {
      if (q.audioKey) usedKeys.add(q.audioKey);
      if (Array.isArray(q.options)) {
        for (const opt of q.options) {
          if (opt.audioKey) usedKeys.add(opt.audioKey);
        }
      }
      if (q.translations) {
        for (const lang of Object.values(q.translations) as any[]) {
          if (lang.audioKey) usedKeys.add(lang.audioKey);
          if (Array.isArray(lang.answers)) {
            for (const ans of lang.answers) {
              if (ans.audioKey) usedKeys.add(ans.audioKey);
            }
          }
        }
      }
    }

    // 2. Thu thập tất cả các key đang được sử dụng trong bảng exam_histories
    console.log('Đang quét bảng exam_histories...');
    const histories = await client.db().collection('exam_histories').find({}).toArray();
    for (const h of histories) {
      if (Array.isArray(h.answers)) {
        for (const ans of h.answers) {
          if (ans.questionSnapshot) {
            if (ans.questionSnapshot.audioKey) usedKeys.add(ans.questionSnapshot.audioKey);
            if (Array.isArray(ans.questionSnapshot.options)) {
              for (const opt of ans.questionSnapshot.options) {
                if (opt.audioKey) usedKeys.add(opt.audioKey);
              }
            }
          }
        }
      }
    }

    // Normalize used keys (remove leading slashes)
    const normalizedUsedKeys = new Set(Array.from(usedKeys).map(k => k.replace(/^\/+/, '')));
    console.log(`Tổng số audio files hợp lệ đang được lưu trong Database: ${normalizedUsedKeys.size}`);

    // 3. Quét S3 bucket thư mục voice2/
    console.log(`Đang quét thư mục voice2/ trên S3 bucket ${bucketName}...`);
    let continuationToken: string | undefined = undefined;
    const orphanKeys: string[] = [];
    let s3TotalScanned = 0;

    do {
      const response = await s3Client.send(new ListObjectsV2Command({
        Bucket: bucketName,
        Prefix: 'voice2/questions/',
        ContinuationToken: continuationToken,
      }));

      if (response.Contents) {
        for (const item of response.Contents) {
          if (item.Key && !item.Key.endsWith('/')) { // Bỏ qua folder
            s3TotalScanned++;
            if (!normalizedUsedKeys.has(item.Key)) {
              orphanKeys.push(item.Key);
            }
          }
        }
      }
      continuationToken = response.NextContinuationToken;
    } while (continuationToken);

    console.log(`Tổng số files tìm thấy trên S3: ${s3TotalScanned}`);
    console.log(`Tổng số files RÁC (mồ côi) có thể xóa: ${orphanKeys.length}`);

    if (isDryRun) {
      console.log('\n--- KẾT QUẢ DRY-RUN ---');
      console.log('Danh sách 10 file rác mẫu:');
      orphanKeys.slice(0, 10).forEach(k => console.log(` - ${k}`));
      if (orphanKeys.length > 0) {
        console.log(`\nĐể xóa thật ${orphanKeys.length} file rác này, hãy chạy lệnh với cờ --apply`);
      }
      return;
    }

    // 4. Xóa thật trên S3 nếu có cờ --apply
    if (orphanKeys.length === 0) {
      console.log('Không có file rác nào để xóa.');
      return;
    }

    console.log(`Bắt đầu xóa ${orphanKeys.length} file...`);
    for (let i = 0; i < orphanKeys.length; i += BATCH_DELETE_SIZE) {
      const batch = orphanKeys.slice(i, i + BATCH_DELETE_SIZE);
      await s3Client.send(new DeleteObjectsCommand({
        Bucket: bucketName,
        Delete: {
          Objects: batch.map(key => ({ Key: key })),
          Quiet: true,
        },
      }));
      console.log(`Đã xóa ${i + batch.length}/${orphanKeys.length} files...`);
    }

    console.log('Đã xóa thành công toàn bộ file mồ côi!');
  } catch (error) {
    console.error('Lỗi trong quá trình quét dọn:', error);
  } finally {
    await client.close();
  }
}

cleanupOrphanS3Audio().catch(console.error);
