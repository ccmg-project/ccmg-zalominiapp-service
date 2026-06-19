/**
 * migrate-indexes.ts
 *
 * Migrate MongoDB indexes cho collection users sau khi thay đổi schema.
 * Chạy:  npx ts-node scripts/migrate-indexes.ts
 *
 * Thêm migration mới: bổ sung vào mảng MIGRATIONS bên dưới.
 */

import { MongoClient, Db,  } from 'mongodb';
import * as dotenv from 'dotenv';
import { IndexOptions } from 'mongoose';

dotenv.config();

// ─── Types ───────────────────────────────────────────────────────────────────

interface IndexMigration {
  /** Tên migration, dùng để log */
  name: string;
  /** Collection cần thao tác */
  collection: string;
  /** Tên index cần drop (nếu có) */
  dropIndex?: string;
  /** Index mới cần tạo (nếu có) */
  createIndex?: { 
    key: Record<string, 1 | -1 | 'text'>;
    options: IndexOptions ;
  };
}

interface MigrationResult {
  name: string;
  status: 'success' | 'skipped' | 'failed';
  message: string;
}

// ─── Migration Definitions ───────────────────────────────────────────────────
//
// Thêm migration mới vào đây. Script chạy tuần tự theo thứ tự mảng.
//
// Ví dụ thêm migration mới:
// {
//   name: '003_add_email_unique_index',
//   collection: 'users',
//   dropIndex: 'email_1',                        // optional
//   createIndex: {
//     key: { email: 1 },
//     options: { name: 'email_1', unique: true, sparse: true },
//   },
// },

const MIGRATIONS: IndexMigration[] = [
  {
    name: '001_fix_zaloId_sparse_index',
    collection: 'users',
    dropIndex: 'zaloId_1',
    createIndex: {
      key: { zaloId: 1 },
      options: {
        name: 'zaloId_1',
        unique: true,
        sparse: true, // null/undefined không bị coi là duplicate
        background: true,
      },
    },
  },
  {
    name: '002_add_email_sparse_index',
    collection: 'users',
    dropIndex: 'email_1',
    createIndex: {
      key: { email: 1 },
      options: {
        name: 'email_1',
        unique: true,
        sparse: true,
        background: true,
      },
    },
  },
];

// ─── Logger ──────────────────────────────────────────────────────────────────

const log = {
  info: (msg: string) =>
    console.log(`  [INFO]  ${msg}`),
  ok: (msg: string) =>
    console.log(`  [OK]    ${msg}`),
  skip: (msg: string) =>
    console.log(`  [SKIP]  ${msg}`),
  error: (msg: string) =>
    console.error(`  [ERROR] ${msg}`),
  section: (msg: string) =>
    console.log(`\n${'─'.repeat(60)}\n  ${msg}\n${'─'.repeat(60)}`),
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function indexExists(db: Db, collectionName: string, indexName: string): Promise<boolean> {
  const collection = db.collection(collectionName);
  const indexes = await collection.indexes();
  return indexes.some((idx) => idx.name === indexName);
}

async function runMigration(db: Db, migration: IndexMigration): Promise<MigrationResult> {
  const { name, collection, dropIndex, createIndex } = migration;
  log.section(`Migration: ${name}`);

  try {
    // 1. Drop index cũ nếu được chỉ định
    if (dropIndex) {
      const exists = await indexExists(db, collection, dropIndex);
      if (exists) {
        log.info(`Dropping index "${dropIndex}" trên collection "${collection}"...`);
        await db.collection(collection).dropIndex(dropIndex);
        log.ok(`Đã drop index "${dropIndex}".`);
      } else {
        log.skip(`Index "${dropIndex}" không tồn tại, bỏ qua drop.`);
      }
    }

    // 2. Tạo index mới nếu được chỉ định
    if (createIndex) {
      const { key, options } = createIndex;
      const newIndexName = options.name as string;

      const alreadyExists = await indexExists(db, collection, newIndexName);
      if (alreadyExists) {
        log.skip(`Index "${newIndexName}" đã tồn tại, bỏ qua tạo mới.`);
      } else {
        log.info(`Tạo index "${newIndexName}" trên collection "${collection}"...`);
        log.info(`  Key: ${JSON.stringify(key)}`);
        log.info(`  Options: ${JSON.stringify(options)}`);

        await db.collection(collection).createIndex(
          key as Record<string, 1 | -1>,
          options as Record<string, unknown>,
        );
        log.ok(`Đã tạo index "${newIndexName}" thành công.`);
      }
    }

    return { name, status: 'success', message: 'Hoàn thành.' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log.error(`Migration "${name}" thất bại: ${message}`);
    return { name, status: 'failed', message };
  }
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const mongoUrl = process.env.MONGODB_URL;
  if (!mongoUrl) {
    console.error('\n[FATAL] Biến môi trường MONGODB_URL chưa được set.\n');
    process.exit(1);
  }

  console.log('\n════════════════════════════════════════════════════════════');
  console.log('  MongoDB Index Migration');
  console.log(`  Thời gian: ${new Date().toISOString()}`);
  console.log('════════════════════════════════════════════════════════════');

  const client = new MongoClient(mongoUrl);

  try {
    log.info('Kết nối tới MongoDB Atlas...');
    await client.connect();
    log.ok('Kết nối thành công.');

    // Lấy tên DB từ connection string, fallback về 'test'
    const dbName = mongoUrl.split('/').pop()?.split('?')[0] || 'test';
    log.info(`Database: ${dbName}`);

    const db = client.db(dbName);
    const results: MigrationResult[] = [];

    // Chạy từng migration tuần tự
    for (const migration of MIGRATIONS) {
      const result = await runMigration(db, migration);
      results.push(result);

      // Dừng nếu một migration thất bại
      if (result.status === 'failed') {
        log.error(`\nDừng lại do migration "${migration.name}" thất bại.`);
        break;
      }
    }

    // ─── Tổng kết ──────────────────────────────────────────────────────────

    console.log('\n════════════════════════════════════════════════════════════');
    console.log('  Kết quả');
    console.log('════════════════════════════════════════════════════════════');

    let hasFailure = false;
    for (const result of results) {
      const icon =
        result.status === 'success' ? '✓' :
        result.status === 'skipped' ? '~' : '✗';

      console.log(`  ${icon} [${result.status.toUpperCase().padEnd(7)}] ${result.name}`);
      if (result.status === 'failed') {
        console.log(`             └─ ${result.message}`);
        hasFailure = true;
      }
    }

    const ran = results.length;
    const total = MIGRATIONS.length;
    const skipped = total - ran;

    console.log('\n────────────────────────────────────────────────────────────');
    console.log(`  Đã chạy: ${ran}/${total} migration${skipped > 0 ? ` (${skipped} chưa chạy do lỗi)` : ''}`);
    console.log('════════════════════════════════════════════════════════════\n');

    if (hasFailure) process.exit(1);
  } finally {
    await client.close();
    log.info('Đã đóng kết nối MongoDB.\n');
  }
}

main().catch((err) => {
  console.error('\n[FATAL]', err instanceof Error ? err.message : err);
  process.exit(1);
});