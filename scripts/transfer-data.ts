/**
 * Transfers every document from every non-system MongoDB collection.
 *
 * Source: SOURCE_MONGODB_URL
 * Target: TARGET_MONGODB_URL, falling back to MONGODB_URL
 *
 * Existing target documents with the same _id are replaced. Documents that
 * exist only in the target are left unchanged.
 *
 * Run:
 *   npm run db:transfer
 */
import {
  AnyBulkWriteOperation,
  Collection,
  Document,
  MongoClient,
} from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

const SOURCE_URI = process.env.SOURCE_MONGODB_URL?.trim();
const TARGET_URI =
  process.env.TARGET_MONGODB_URL?.trim() || process.env.MONGODB_URL?.trim();
const BATCH_SIZE = 500;

interface TransferResult {
  collectionName: string;
  sourceCount: number;
  processedCount: number;
}

interface TransferFailure {
  collectionName: string;
  message: string;
}

async function flushBatch(
  targetCollection: Collection<Document>,
  operations: AnyBulkWriteOperation<Document>[],
): Promise<void> {
  if (operations.length === 0) return;

  await targetCollection.bulkWrite(operations, {
    ordered: false,
  });
}

async function transferCollection(
  sourceClient: MongoClient,
  targetClient: MongoClient,
  collectionName: string,
): Promise<TransferResult> {
  const sourceCollection = sourceClient.db().collection(collectionName);
  const targetCollection = targetClient.db().collection(collectionName);
  const sourceCount = await sourceCollection.countDocuments({});

  console.log(`Transferring ${collectionName}: ${sourceCount} documents`);

  if (sourceCount === 0) {
    const targetDb = targetClient.db();
    const collectionExists = await targetDb
      .listCollections({ name: collectionName }, { nameOnly: true })
      .hasNext();

    if (!collectionExists) {
      await targetDb.createCollection(collectionName);
      console.log(`Created empty collection ${collectionName}`);
    }

    return { collectionName, sourceCount, processedCount: 0 };
  }

  const cursor = sourceCollection.find({});
  let operations: AnyBulkWriteOperation<Document>[] = [];
  let processedCount = 0;

  for await (const document of cursor) {
    operations.push({
      replaceOne: {
        filter: { _id: document._id },
        replacement: document,
        upsert: true,
      },
    });

    if (operations.length >= BATCH_SIZE) {
      await flushBatch(targetCollection, operations);
      processedCount += operations.length;
      operations = [];
    }
  }

  if (operations.length > 0) {
    await flushBatch(targetCollection, operations);
    processedCount += operations.length;
  }

  if (processedCount !== sourceCount) {
    throw new Error(
      `Transfer count mismatch for ${collectionName}: expected ${sourceCount}, processed ${processedCount}`,
    );
  }

  console.log(`Completed ${collectionName}: ${processedCount} documents`);
  return { collectionName, sourceCount, processedCount };
}

async function transferData(): Promise<void> {
  if (!SOURCE_URI || !TARGET_URI) {
    throw new Error(
      'SOURCE_MONGODB_URL and TARGET_MONGODB_URL (or MONGODB_URL) are required',
    );
  }

  const sourceClient = new MongoClient(SOURCE_URI);
  const targetClient = new MongoClient(TARGET_URI);

  try {
    await Promise.all([sourceClient.connect(), targetClient.connect()]);

    const sourceDb = sourceClient.db();
    const targetDb = targetClient.db();

    if (
      sourceClient.options.hosts?.toString() ===
        targetClient.options.hosts?.toString() &&
      sourceDb.databaseName === targetDb.databaseName
    ) {
      throw new Error('Source and target must be different databases');
    }

    console.log(`Source: ${sourceDb.databaseName}`);
    console.log(`Target: ${targetDb.databaseName}`);

    const collections = await sourceDb
      .listCollections({}, { nameOnly: true })
      .toArray();
    const collectionNames = collections
      .map(({ name }) => name)
      .filter((name) => !name.startsWith('system.'))
      .sort();

    const results: TransferResult[] = [];
    const failures: TransferFailure[] = [];
    for (const collectionName of collectionNames) {
      try {
        results.push(
          await transferCollection(sourceClient, targetClient, collectionName),
        );
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        failures.push({ collectionName, message });
        console.error(`Failed ${collectionName}: ${message}`);
      }
    }

    const totalDocuments = results.reduce(
      (total, result) => total + result.processedCount,
      0,
    );
    console.log(
      `Transfer completed: ${totalDocuments} documents across ${results.length} collections`,
    );

    if (failures.length > 0) {
      const summary = failures
        .map(({ collectionName, message }) => `${collectionName}: ${message}`)
        .join('\n');
      throw new Error(
        `${failures.length} collection(s) failed during transfer:\n${summary}`,
      );
    }
  } finally {
    await Promise.allSettled([sourceClient.close(), targetClient.close()]);
  }
}

transferData().catch((error: unknown) => {
  console.error('Data transfer failed:', error);
  process.exitCode = 1;
});
