/**
 * Chuẩn hóa dữ liệu cũ về contract hiện tại của BE/FE.
 *
 * Chạy kiểm tra:
 *   npm run db:migrate-data-shape
 *
 * Chạy ghi dữ liệu:
 *   npm run db:migrate-data-shape:apply
 *
 * Phạm vi xử lý:
 * - Dữ liệu nghiệp vụ trong MONGODB_URL: category/status của question, exam, topic, lesson, essay.
 * - Dữ liệu approval trong APPROVAL_MONGODB_URI: batchType, category, payload và preview của request.
 */
import { AnyBulkWriteOperation, MongoClient, Db, Document } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

type MigrationMode = 'dry-run' | 'apply';

interface MigrationContext {
  mode: MigrationMode;
  batchSize: number;
}

interface MigrationSummary {
  database: string;
  collection: string;
  scanned: number;
  changed: number;
  warnings: string[];
}

const CATEGORY_VALUES = new Set(['CO_SO', 'CHUYEN_MON']);
const QUESTION_STATUS_VALUES = new Set(['active', 'inactive', 'outDate']);
const BATCH_TYPE_VALUES = new Set(['import_question', 'import_dictionary']);

const DEFAULT_BATCH_SIZE = 500;

const args = new Set(process.argv.slice(2));
const mode: MigrationMode = args.has('--apply') ? 'apply' : 'dry-run';

const log = {
  info: (message: string) => console.log(`[INFO] ${message}`),
  ok: (message: string) => console.log(`[OK] ${message}`),
  warn: (message: string) => console.warn(`[WARN] ${message}`),
};

function removeVietnameseTone(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function normalizeToken(value: unknown): string {
  return removeVietnameseTone(String(value || '').trim())
    .replace(/([a-z])([A-Z])/g, '$1_$2')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

function normalizeCategory(value: unknown): string | null {
  const rawValue = String(value || '').trim();
  if (!rawValue) return null;
  if (CATEGORY_VALUES.has(rawValue)) return rawValue;

  const token = normalizeToken(rawValue);
  if (['CO_SO', 'COSO', 'KIEN_THUC_CO_SO', 'KIEN_THUC_COSO'].includes(token)) {
    return 'CO_SO';
  }
  if (
    ['CHUYEN_MON', 'CHUYENMON', 'KIEN_THUC_CHUYEN_MON', 'KIEN_THUC_CHUYENMON'].includes(
      token,
    )
  ) {
    return 'CHUYEN_MON';
  }

  return null;
}

function normalizeQuestionStatus(value: unknown): string | null {
  const rawValue = String(value || '').trim();
  if (!rawValue) return null;
  if (QUESTION_STATUS_VALUES.has(rawValue)) return rawValue;

  const token = normalizeToken(rawValue);
  if (token === 'ACTIVE') return 'active';
  if (token === 'INACTIVE') return 'inactive';
  if (['OUTDATE', 'OUT_DATE', 'OUT_DATED', 'OUTDATED'].includes(token)) return 'outDate';

  return null;
}

function normalizeBatchType(value: unknown, moduleName?: unknown): string | null {
  const rawValue = String(value || '').trim();
  if (BATCH_TYPE_VALUES.has(rawValue)) return rawValue;

  const token = normalizeToken(rawValue);
  if (['IMPORT_QUESTION', 'QUESTION'].includes(token)) return 'import_question';
  if (['IMPORT_DICTIONARY', 'DICTIONARY'].includes(token)) return 'import_dictionary';

  const normalizedModule = normalizeToken(moduleName);
  if (normalizedModule === 'QUESTION') return 'import_question';
  if (normalizedModule === 'DICTIONARY') return 'import_dictionary';

  return null;
}

function normalizeFieldByKey(key: string, value: unknown, moduleName?: unknown): unknown {
  if (key === 'category') {
    return normalizeCategory(value) ?? value;
  }
  if (key === 'batchType') {
    return normalizeBatchType(value, moduleName) ?? value;
  }
  if (['status', 'targetStatus'].includes(key)) {
    return normalizeQuestionStatus(value) ?? value;
  }
  if (key === 'previousStatuses' && Array.isArray(value)) {
    return value.map((item) => normalizeQuestionStatus(item) ?? item);
  }

  return value;
}

function normalizeNestedData(value: unknown, moduleName?: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => normalizeNestedData(item, moduleName));
  }
  if (!value || typeof value !== 'object') {
    return value;
  }

  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, itemValue] of Object.entries(source)) {
    const normalizedValue = normalizeNestedData(itemValue, moduleName);
    result[key] = normalizeFieldByKey(key, normalizedValue, moduleName);
  }

  return result;
}

function hasChanged(before: unknown, after: unknown): boolean {
  return JSON.stringify(before) !== JSON.stringify(after);
}

function buildSetForBusinessDocument(document: Document): Record<string, unknown> {
  const update: Record<string, unknown> = {};
  const category = normalizeCategory(document.category);
  const status = normalizeQuestionStatus(document.status);

  if (category && category !== document.category) update.category = category;
  if (status && status !== document.status) update.status = status;

  return update;
}

function buildSetForTopicDocument(document: Document): Record<string, unknown> {
  const update: Record<string, unknown> = {};
  const category = normalizeCategory(document.category);

  if (category && category !== document.category) update.category = category;

  return update;
}

function buildSetForImportBatch(document: Document): Record<string, unknown> {
  const update: Record<string, unknown> = {};
  const category = normalizeCategory(document.category);
  const batchType = normalizeBatchType(document.batchType, document.module);

  if (category && category !== document.category) update.category = category;
  if (batchType && batchType !== document.batchType) update.batchType = batchType;

  return update;
}

function buildSetForChangeRequest(document: Document): Record<string, unknown> {
  const update: Record<string, unknown> = {};
  const category = normalizeCategory(document.category);
  const batchType = normalizeBatchType(document.batchType, document.module);
  const payload = normalizeNestedData(document.payload, document.module);
  const preview = normalizeNestedData(document.preview, document.module);

  if (category && category !== document.category) update.category = category;
  if (batchType && batchType !== document.batchType) update.batchType = batchType;
  if (hasChanged(document.payload, payload)) update.payload = payload;
  if (hasChanged(document.preview, preview)) update.preview = preview;

  return update;
}

async function migrateCollection(input: {
  db: Db;
  collectionName: string;
  context: MigrationContext;
  buildUpdate: (document: Document) => Record<string, unknown>;
}): Promise<MigrationSummary> {
  const { db, collectionName, context, buildUpdate } = input;
  const collection = db.collection(collectionName);
  const total = await collection.countDocuments();
  const summary: MigrationSummary = {
    database: db.databaseName,
    collection: collectionName,
    scanned: 0,
    changed: 0,
    warnings: [],
  };
  const operations: AnyBulkWriteOperation<Document>[] = [];

  log.info(`Quét ${db.databaseName}.${collectionName} (${total} document).`);

  const cursor = collection.find({});
  for await (const document of cursor) {
    summary.scanned += 1;
    const update = buildUpdate(document);
    if (Object.keys(update).length === 0) continue;

    summary.changed += 1;
    if (summary.warnings.length < 5) {
      summary.warnings.push(`${String(document._id)} => ${JSON.stringify(update)}`);
    }

    if (context.mode === 'apply') {
      operations.push({
        updateOne: {
          filter: { _id: document._id },
          update: { $set: update },
        },
      });
    }

    if (operations.length >= context.batchSize) {
      await collection.bulkWrite(operations, { ordered: false });
      operations.length = 0;
    }
  }

  if (operations.length > 0) {
    await collection.bulkWrite(operations, { ordered: false });
  }

  log.ok(
    `${db.databaseName}.${collectionName}: scanned=${summary.scanned}, changed=${summary.changed}`,
  );
  summary.warnings.forEach((item) => log.info(`Mẫu thay đổi: ${item}`));

  return summary;
}

async function withMongoClient<T>(
  uri: string,
  label: string,
  callback: (client: MongoClient) => Promise<T>,
): Promise<T | null> {
  if (!uri) {
    log.warn(`Bỏ qua ${label} vì chưa cấu hình connection string.`);
    return null;
  }

  const client = new MongoClient(uri);
  try {
    await client.connect();
    return await callback(client);
  } finally {
    await client.close();
  }
}

async function migrateBusinessDatabase(context: MigrationContext): Promise<MigrationSummary[]> {
  const uri = String(process.env.MONGODB_URL || '').trim();
  return (
    (await withMongoClient(uri, 'runtime database', async (client) => {
      const db = client.db();
      return Promise.all([
        migrateCollection({
          db,
          collectionName: 'questions',
          context,
          buildUpdate: buildSetForBusinessDocument,
        }),
        migrateCollection({
          db,
          collectionName: 'exams',
          context,
          buildUpdate: buildSetForBusinessDocument,
        }),
        migrateCollection({
          db,
          collectionName: 'custom_exams',
          context,
          buildUpdate: buildSetForBusinessDocument,
        }),
        migrateCollection({
          db,
          collectionName: 'essays',
          context,
          buildUpdate: buildSetForTopicDocument,
        }),
        migrateCollection({
          db,
          collectionName: 'topics',
          context,
          buildUpdate: buildSetForTopicDocument,
        }),
        migrateCollection({
          db,
          collectionName: 'lessons',
          context,
          buildUpdate: buildSetForTopicDocument,
        }),
      ]);
    })) || []
  );
}

async function migrateApprovalDatabase(context: MigrationContext): Promise<MigrationSummary[]> {
  const uri = String(process.env.APPROVAL_MONGODB_URI || '').trim();
  const dbName = String(process.env.APPROVAL_MONGODB_DB_NAME || 'ccmg_approval').trim();

  return (
    (await withMongoClient(uri, 'approval database', async (client) => {
      const db = client.db(dbName);
      return Promise.all([
        migrateCollection({
          db,
          collectionName: 'import_batches',
          context,
          buildUpdate: buildSetForImportBatch,
        }),
        migrateCollection({
          db,
          collectionName: 'change_requests',
          context,
          buildUpdate: buildSetForChangeRequest,
        }),
      ]);
    })) || []
  );
}

async function main(): Promise<void> {
  const context: MigrationContext = {
    mode,
    batchSize: DEFAULT_BATCH_SIZE,
  };

  log.info(`Chế độ chạy: ${context.mode}. Thêm --apply để ghi dữ liệu.`);
  const summaries = [
    ...(await migrateBusinessDatabase(context)),
    ...(await migrateApprovalDatabase(context)),
  ];

  const totalChanged = summaries.reduce((sum, item) => sum + item.changed, 0);
  log.ok(`Hoàn tất migration. Tổng document cần cập nhật: ${totalChanged}.`);
  if (context.mode === 'dry-run') {
    log.warn('Đây là dry-run, chưa ghi dữ liệu. Chạy lại với --apply để cập nhật DB.');
  }
}

main().catch((error) => {
  console.error('[ERROR] Migration thất bại:', error);
  process.exit(1);
});
