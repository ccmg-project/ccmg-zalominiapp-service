/**
 * Backfills legacy dictionaries into the multilingual dictionary shape.
 *
 * Dry run:
 *   npm run db:migrate-dictionary-multilingual
 *
 * Backfill while retaining legacy fields:
 *   npm run db:migrate-dictionary-multilingual:apply
 *
 * Backfill and remove legacy root fields:
 *   npm run db:migrate-dictionary-multilingual:apply -- --cleanup-legacy
 *
 * Test one dictionary:
 *   npm run db:migrate-dictionary-multilingual -- --dictionary-id=<object-id>
 *
 * Connection: MONGODB_URL
 */
import {
  AnyBulkWriteOperation,
  Document,
  MongoClient,
  ObjectId,
} from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

const DEFAULT_BATCH_SIZE = 500;
const LEGACY_FIELDS = [
  'term',
  'definition',
] as const;

interface MigrationStats {
  scanned: number;
  changed: number;
  skipped: number;
  failed: number;
  cleaned: number;
}

interface MigrationConfig {
  apply: boolean;
  cleanupLegacy: boolean;
  batchSize: number;
  dictionaryId?: ObjectId;
}

function readArgument(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv
    .find((argument) => argument.startsWith(prefix))
    ?.slice(prefix.length);
}

function readConfig(): MigrationConfig {
  const apply = process.argv.includes('--apply');
  const cleanupLegacy = process.argv.includes('--cleanup-legacy');
  const rawBatchSize = Number(readArgument('batch-size') || DEFAULT_BATCH_SIZE);
  const rawDictionaryId = readArgument('dictionary-id');

  if (cleanupLegacy && !apply) {
    throw new Error('--cleanup-legacy requires --apply');
  }
  if (!Number.isInteger(rawBatchSize) || rawBatchSize < 1) {
    throw new Error('--batch-size must be a positive integer');
  }
  if (rawDictionaryId && !ObjectId.isValid(rawDictionaryId)) {
    throw new Error('--dictionary-id must be a valid ObjectId');
  }

  return {
    apply,
    cleanupLegacy,
    batchSize: rawBatchSize,
    dictionaryId: rawDictionaryId ? new ObjectId(rawDictionaryId) : undefined,
  };
}

function cleanString(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .trim();
}

function hasLegacyFields(document: Document): boolean {
  return LEGACY_FIELDS.some((field) =>
    Object.prototype.hasOwnProperty.call(document, field),
  );
}

function hasVietnameseTranslationShape(document: Document): boolean {
  const translation = document.translations?.vi;
  return Boolean(
    translation &&
    cleanString(translation.term) &&
    cleanString(translation.definition),
  );
}

function buildMigrationUpdate(
  document: Document,
  cleanupLegacy: boolean,
): Document | null {
  const set: Record<string, unknown> = {};
  const alreadyTranslated = hasVietnameseTranslationShape(document);

  if (!alreadyTranslated) {
    const term = cleanString(document.term);
    const definition = cleanString(document.definition);

    if (!term) throw new Error('Dictionary term is empty');
    if (!definition) throw new Error('Dictionary definition is empty');

    // Mongoose maps format requires string keys for translation Map.
    set['translations'] = {
      vi: {
        term,
        definition,
      }
    };
  }

  const update: Document = {};
  if (Object.keys(set).length > 0) update.$set = set;

  const unset: Record<string, string> = {};
  
  if (cleanupLegacy && (alreadyTranslated || set['translations'])) {
    Object.assign(
      unset,
      Object.fromEntries(
        LEGACY_FIELDS.filter((field) =>
          Object.prototype.hasOwnProperty.call(document, field),
        ).map((field) => [field, '']),
      ),
    );
  }
  if (Object.keys(unset).length > 0) update.$unset = unset;

  return Object.keys(update).length > 0 ? update : null;
}

async function flushOperations(
  client: MongoClient,
  operations: AnyBulkWriteOperation<Document>[],
): Promise<void> {
  if (operations.length === 0) return;
  await client
    .db()
    .collection('dictionaries')
    .bulkWrite(operations, { ordered: false });
  operations.length = 0;
}

async function migrateDictionaries(): Promise<void> {
  const config = readConfig();
  const uri = cleanString(process.env.MONGODB_URL);
  if (!uri) {
    throw new Error('MONGODB_URL is required');
  }

  const client = new MongoClient(uri);
  const stats: MigrationStats = {
    scanned: 0,
    changed: 0,
    skipped: 0,
    failed: 0,
    cleaned: 0,
  };
  const failures: string[] = [];
  const operations: AnyBulkWriteOperation<Document>[] = [];

  try {
    await client.connect();
    const collection = client.db().collection('dictionaries');
    const filter = config.dictionaryId ? { _id: config.dictionaryId } : {};

    console.log(
      `Dictionary migration: mode=${config.apply ? 'apply' : 'dry-run'}, database=${client.db().databaseName}, cleanupLegacy=${config.cleanupLegacy}`,
    );

    for await (const document of collection.find(filter)) {
      stats.scanned += 1;

      let update: Document | null;
      try {
        update = buildMigrationUpdate(document, config.cleanupLegacy);
      } catch (error: unknown) {
        stats.failed += 1;
        const message = error instanceof Error ? error.message : String(error);
        if (failures.length < 20) failures.push(`${document._id}: ${message}`);
        continue;
      }

      if (!update) {
        stats.skipped += 1;
        continue;
      }

      stats.changed += 1;
      if (update.$unset && hasLegacyFields(document)) stats.cleaned += 1;

      if (stats.changed <= 5) {
        console.log(
          `Sample ${document._id}: set=${Object.keys(update.$set || {}).join(',') || '-'}, unset=${Object.keys(update.$unset || {}).join(',') || '-'}`,
        );
      }

      if (config.apply) {
        operations.push({
          updateOne: {
            filter: { _id: document._id },
            update,
          },
        });
      }

      if (operations.length >= config.batchSize) {
        await flushOperations(client, operations);
      }
    }

    if (config.apply) await flushOperations(client, operations);

    console.log(JSON.stringify(stats, null, 2));
    failures.forEach((failure) => console.error(`Failed ${failure}`));

    if (stats.failed > 0) {
      throw new Error(
        `${stats.failed} dictionary(s) could not be migrated; no legacy fields were removed from those documents`,
      );
    }
  } finally {
    await client.close();
  }
}

migrateDictionaries().catch((error: unknown) => {
  console.error('Dictionary migration failed:', error);
  process.exitCode = 1;
});
