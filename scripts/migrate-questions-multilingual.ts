/**
 * Backfills legacy questions into the multilingual question shape.
 *
 * Dry run:
 *   npm run db:migrate-questions-multilingual
 *
 * Backfill while retaining legacy fields:
 *   npm run db:migrate-questions-multilingual:apply
 *
 * Backfill and remove legacy root fields:
 *   npm run db:migrate-questions-multilingual:apply -- --cleanup-legacy
 *
 * Test one question:
 *   npm run db:migrate-questions-multilingual -- --question-id=<object-id>
 *
 * Connection: QUESTION_MIGRATION_MONGODB_URL, falling back to MONGODB_URL.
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
  'content',
  'options',
  'explanation',
  'audioKey',
  'annotations',
] as const;
const REMOVED_FIELDS = ['questionCode', 'score', 'version'] as const;

interface LegacyOption {
  key?: unknown;
  text?: unknown;
  isCorrect?: unknown;
  audioKey?: unknown;
}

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
  questionId?: ObjectId;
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
  const rawQuestionId = readArgument('question-id');

  if (cleanupLegacy && !apply) {
    throw new Error('--cleanup-legacy requires --apply');
  }
  if (!Number.isInteger(rawBatchSize) || rawBatchSize < 1) {
    throw new Error('--batch-size must be a positive integer');
  }
  if (rawQuestionId && !ObjectId.isValid(rawQuestionId)) {
    throw new Error('--question-id must be a valid ObjectId');
  }

  return {
    apply,
    cleanupLegacy,
    batchSize: rawBatchSize,
    questionId: rawQuestionId ? new ObjectId(rawQuestionId) : undefined,
  };
}

function cleanString(value: unknown): string {
  return String(value ?? '')
    .normalize('NFC')
    .trim();
}

function normalizeAnswers(
  options: LegacyOption[],
): Array<Record<string, unknown>> {
  const answers = options.map((option, index) => {
    const id = cleanString(
      option.key || String.fromCharCode(65 + index),
    ).toUpperCase();
    const text = cleanString(option.text);
    const audioKey = cleanString(option.audioKey).replace(/^\/+/, '');

    if (!id || !text) {
      throw new Error(`Option ${index + 1} is missing key or text`);
    }

    return {
      id,
      text,
      ...(audioKey ? { audioKey } : {}),
    };
  });

  if (answers.length < 2) {
    throw new Error('Question must have at least two options');
  }
  if (new Set(answers.map((answer) => answer.id)).size !== answers.length) {
    throw new Error('Question contains duplicate option keys');
  }
  return answers;
}

function hasVietnameseTranslationShape(document: Document): boolean {
  const translation = document.translations?.vi;
  return Boolean(
    translation &&
    cleanString(translation.content) &&
    Array.isArray(translation.answers) &&
    translation.answers.length >= 2,
  );
}

function resolveCorrectOptionKey(document: Document): string {
  const storedKey = cleanString(document.correctAnswerId).toUpperCase();
  if (storedKey) return storedKey;

  const translatedAnswers = Array.isArray(document.translations?.vi?.answers)
    ? document.translations.vi.answers
    : [];
  const translatedCorrectAnswers = translatedAnswers.filter(
    (answer: Document) => answer.isCorrect === true,
  );
  if (translatedCorrectAnswers.length === 1) {
    return cleanString(
      translatedCorrectAnswers[0].id || translatedCorrectAnswers[0].key,
    ).toUpperCase();
  }

  const legacyOptions = Array.isArray(document.options)
    ? (document.options as LegacyOption[])
    : [];
  const correctOptions = legacyOptions.filter(
    (option) => option.isCorrect === true,
  );
  if (correctOptions.length !== 1) {
    throw new Error(
      `Cannot resolve the correct option; found ${correctOptions.length} legacy correct options`,
    );
  }
  return cleanString(correctOptions[0].key).toUpperCase();
}

function buildTranslatedAnswerUpdates(
  document: Document,
  correctOptionKey: string,
): Record<string, unknown> {
  const translations = document.translations || {};
  const updates: Record<string, unknown> = {};
  let hasVietnameseAnswers = false;

  for (const [language, translation] of Object.entries(translations)) {
    const answers = Array.isArray((translation as Document)?.answers)
      ? (translation as Document).answers
      : [];
    if (answers.length === 0) continue;
    if (language === 'vi') hasVietnameseAnswers = true;

    const answerIds = answers.map((answer: Document) =>
      cleanString(answer.id || answer.key).toUpperCase(),
    );
    if (!answerIds.includes(correctOptionKey)) {
      throw new Error(
        `Translation ${language} does not contain correct option ${correctOptionKey}`,
      );
    }

    const needsCleanup =
      Object.prototype.hasOwnProperty.call(translation, 'keywords') ||
      answers.some((answer: Document) =>
        Object.prototype.hasOwnProperty.call(answer, 'isCorrect'),
      );
    if (!needsCleanup) continue;

    const normalizedAnswers = answers.map((answer: Document) => {
      const { isCorrect, ...storedAnswer } = answer;
      return storedAnswer;
    });
    const { keywords, ...storedTranslation } = translation as Document;
    updates[`translations.${language}`] = {
      ...storedTranslation,
      answers: normalizedAnswers,
    };
  }

  if (!hasVietnameseAnswers) {
    throw new Error('Vietnamese translation answers are missing');
  }
  return updates;
}

function hasLegacyFields(document: Document): boolean {
  return LEGACY_FIELDS.some((field) =>
    Object.prototype.hasOwnProperty.call(document, field),
  );
}

function buildMigrationUpdate(
  document: Document,
  cleanupLegacy: boolean,
): Document | null {
  const set: Record<string, unknown> = {};
  const alreadyTranslated = hasVietnameseTranslationShape(document);
  const correctAnswerId = resolveCorrectOptionKey(document);

  if (alreadyTranslated) {
    Object.assign(set, buildTranslatedAnswerUpdates(document, correctAnswerId));
  } else {
    const content = cleanString(document.content);
    const options = Array.isArray(document.options)
      ? (document.options as LegacyOption[])
      : [];

    if (!content) throw new Error('Question content is empty');

    const answers = normalizeAnswers(options);
    if (!answers.some((answer) => answer.id === correctAnswerId)) {
      throw new Error(
        `Vietnamese answers do not contain correct option ${correctAnswerId}`,
      );
    }

    set['translations.vi'] = {
      content,
      answers,
      explanation: cleanString(document.explanation),
      audioKey: cleanString(document.audioKey).replace(/^\/+/, ''),
      annotations: Array.isArray(document.annotations)
        ? document.annotations
        : [],
    };
  }
  if (cleanString(document.correctAnswerId).toUpperCase() !== correctAnswerId) {
    set.correctAnswerId = correctAnswerId;
  }
  const update: Document = {};
  if (Object.keys(set).length > 0) update.$set = set;

  const unset = Object.fromEntries(
    REMOVED_FIELDS.filter((field) =>
      Object.prototype.hasOwnProperty.call(document, field),
    ).map((field) => [field, '']),
  );

  if (cleanupLegacy && (alreadyTranslated || set['translations.vi'])) {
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
    .collection('questions')
    .bulkWrite(operations, { ordered: false });
  operations.length = 0;
}

async function migrateQuestions(): Promise<void> {
  const config = readConfig();
  const uri = cleanString(
    process.env.QUESTION_MIGRATION_MONGODB_URL || process.env.MONGODB_URL,
  );
  if (!uri) {
    throw new Error(
      'QUESTION_MIGRATION_MONGODB_URL or MONGODB_URL is required',
    );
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
    const collection = client.db().collection('questions');
    const filter = config.questionId ? { _id: config.questionId } : {};

    console.log(
      `Question migration: mode=${config.apply ? 'apply' : 'dry-run'}, database=${client.db().databaseName}, cleanupLegacy=${config.cleanupLegacy}`,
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
        `${stats.failed} question(s) could not be migrated; no legacy fields were removed from those documents`,
      );
    }
  } finally {
    await client.close();
  }
}

migrateQuestions().catch((error: unknown) => {
  console.error('Question migration failed:', error);
  process.exitCode = 1;
});
