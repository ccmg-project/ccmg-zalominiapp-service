/**
 * Removes legacy examType from exam_histories and keeps type as the only exam kind field.
 *
 * Dry run:
 *   npm run db:migrate-exam-history-remove-exam-type
 *
 * Apply:
 *   npm run db:migrate-exam-history-remove-exam-type:apply
 */
import { MongoClient } from 'mongodb';
import * as dotenv from 'dotenv';

dotenv.config();

function cleanString(value: unknown): string {
  return String(value ?? '').trim();
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const uri = cleanString(process.env.MONGODB_URL);
  if (!uri) {
    throw new Error('MONGODB_URL is required');
  }

  const client = new MongoClient(uri);
  try {
    await client.connect();
    const collection = client.db().collection('exam_histories');
    const filter = { examType: { $exists: true } };
    const total = await collection.countDocuments(filter);

    console.log(
      `Exam history examType cleanup: mode=${apply ? 'apply' : 'dry-run'}, database=${client.db().databaseName}, matched=${total}`,
    );

    if (!apply || total === 0) return;

    const copyMissingType = await collection.updateMany(
      {
        examType: { $exists: true },
        $or: [{ type: { $exists: false } }, { type: null }, { type: '' }],
      },
      [{ $set: { type: '$examType' } }],
    );
    const unsetExamType = await collection.updateMany(filter, {
      $unset: { examType: '' },
    });

    console.log(
      JSON.stringify(
        {
          copiedMissingType: copyMissingType.modifiedCount,
          removedExamType: unsetExamType.modifiedCount,
        },
        null,
        2,
      ),
    );
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(
    error instanceof Error
      ? `Exam history examType cleanup failed: ${error.message}`
      : error,
  );
  process.exitCode = 1;
});
