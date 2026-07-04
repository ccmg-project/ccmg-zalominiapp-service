/**
 * Copy data from legacy Mongoose default collection names to explicit
 * snake_case collection names.
 *
 * Dry run:
 *   npm run db:migrate-collection-names
 *
 * Apply:
 *   npm run db:migrate-collection-names:apply
 *
 * Optional cleanup after verifying the new collections:
 *   npm run db:migrate-collection-names:apply -- --drop-old
 */
import { Collection, Document, MongoClient } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

type MigrationMode = 'dry-run' | 'apply';

interface CollectionRenamePlan {
  oldName: string;
  newName: string;
}

const COLLECTION_RENAME_PLANS: CollectionRenamePlan[] = [
  { oldName: 'wrongquestions', newName: 'wrong_questions' },
  { oldName: 'rolepermissions', newName: 'role_permissions' },
  { oldName: 'userroles', newName: 'user_roles' },
  { oldName: 'examhistories', newName: 'exam_histories' },
  { oldName: 'customexams', newName: 'custom_exams' },
  { oldName: 'rankingconfigs', newName: 'ranking_configs' },
  { oldName: 'userrankingprofiles', newName: 'user_ranking_profiles' },
  { oldName: 'pointtransactions', newName: 'point_transactions' },
];

const BATCH_SIZE = 500;
const args = new Set(process.argv.slice(2));
const mode: MigrationMode = args.has('--apply') ? 'apply' : 'dry-run';
const dropOld = args.has('--drop-old');

const log = {
  info: (message: string) => console.log(`[INFO] ${message}`),
  ok: (message: string) => console.log(`[OK] ${message}`),
  warn: (message: string) => console.warn(`[WARN] ${message}`),
};

async function collectionExists(
  client: MongoClient,
  collectionName: string,
): Promise<boolean> {
  const collections = await client
    .db()
    .listCollections({ name: collectionName }, { nameOnly: true })
    .toArray();
  return collections.length > 0;
}

async function copyMissingDocuments(input: {
  source: Collection<Document>;
  target: Collection<Document>;
}): Promise<{ copied: number; skipped: number }> {
  const { source, target } = input;
  let copied = 0;
  let skipped = 0;
  let batch: Document[] = [];

  async function flushBatch() {
    if (!batch.length) return;

    const ids = batch.map((document) => document._id);
    const existingIds = new Set(
      (
        await target
          .find({ _id: { $in: ids } }, { projection: { _id: 1 } })
          .toArray()
      ).map((document) => String(document._id)),
    );
    const missingDocuments = batch.filter(
      (document) => !existingIds.has(String(document._id)),
    );

    skipped += batch.length - missingDocuments.length;
    if (missingDocuments.length > 0) {
      await target.insertMany(missingDocuments, { ordered: false });
      copied += missingDocuments.length;
    }

    batch = [];
  }

  const cursor = source.find({});
  for await (const document of cursor) {
    batch.push(document);
    if (batch.length >= BATCH_SIZE) {
      await flushBatch();
    }
  }

  await flushBatch();
  return { copied, skipped };
}

async function migrateCollection(
  client: MongoClient,
  plan: CollectionRenamePlan,
): Promise<void> {
  const db = client.db();
  const oldExists = await collectionExists(client, plan.oldName);
  const newExists = await collectionExists(client, plan.newName);

  if (!oldExists) {
    log.info(
      `Skip ${plan.oldName} -> ${plan.newName}: legacy collection not found.`,
    );
    return;
  }

  const source = db.collection(plan.oldName);
  const target = db.collection(plan.newName);
  const oldCount = await source.countDocuments();
  const newCount = newExists ? await target.countDocuments() : 0;

  log.info(
    `${plan.oldName} -> ${plan.newName}: old=${oldCount}, new=${newCount}, mode=${mode}`,
  );

  if (mode === 'dry-run' || oldCount === 0) return;

  const result = await copyMissingDocuments({ source, target });
  log.ok(
    `${plan.oldName} -> ${plan.newName}: copied=${result.copied}, skipped_existing=${result.skipped}`,
  );

  if (dropOld) {
    await source.drop();
    log.warn(`Dropped legacy collection ${plan.oldName}.`);
  }
}

async function main(): Promise<void> {
  const uri = String(
    process.env.MONGODB_URL || process.env.DATABASE_URL || '',
  ).trim();
  if (!uri) {
    throw new Error('MONGODB_URL or DATABASE_URL is required.');
  }

  if (dropOld && mode !== 'apply') {
    throw new Error('--drop-old can only be used with --apply.');
  }

  const client = new MongoClient(uri);
  try {
    await client.connect();
    log.info(`Database: ${client.db().databaseName}`);
    for (const plan of COLLECTION_RENAME_PLANS) {
      await migrateCollection(client, plan);
    }
    if (mode === 'dry-run') {
      log.warn('Dry-run only. Re-run with --apply to copy data.');
    }
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(
    error instanceof Error
      ? `Collection name migration failed: ${error.message}`
      : error,
  );
  process.exit(1);
});
