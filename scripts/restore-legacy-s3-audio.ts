/**
 * Restores the legacy `voices/` structure from the `voice2/` structure using a JSON backup file.
 * Copies files back from `voice2/` to `voices/` on S3 and reconstructs the legacy fields in MongoDB.
 *
 * Cách chạy lệnh (How to run):
 * npx ts-node -r tsconfig-paths/register scripts/restore-legacy-s3-audio.ts --json-path="d:/Job(BackupMoi)/app-ccmg-v2.questions.json"
 */
import { MongoClient, AnyBulkWriteOperation, Document as MongoDocument, ObjectId } from 'mongodb';
import { S3Client, CopyObjectCommand, ListObjectsV2Command, HeadObjectCommand } from '@aws-sdk/client-s3';
import * as fs from 'fs';
import * as path from 'path';
import * as dotenv from 'dotenv';

dotenv.config();

const BATCH_SIZE = 50;

function readArgument(name: string): string {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length) || '';
}

async function restoreLegacyS3Audio() {
  const uri = process.env.MONGODB_URL;
  const bucketName = process.env.AWS_S3_BUCKET || '';
  const jsonPath = readArgument('json-path');

  const absoluteJsonPath = path.resolve(jsonPath);
  console.log(`Reading backup JSON from ${absoluteJsonPath}...`);
  const rawData = fs.readFileSync(absoluteJsonPath, 'utf8');
  const legacyQuestions = JSON.parse(rawData);
  console.log(`Loaded ${legacyQuestions.length} legacy questions.`);

  const s3Client = new S3Client({
    region: process.env.AWS_REGION || 'ap-southeast-2',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    },
  });

  const client = new MongoClient(uri!);
  
  let processed = 0;
  let restored = 0;
  let s3Errors = 0;

  try {
    await client.connect();
    console.log('Connected to MongoDB');
    const collection = client.db().collection('questions');
    let operations: AnyBulkWriteOperation<MongoDocument>[] = [];
    const cursor = collection.find({ "translations": { $exists: true } });
    
    // Helper to find file in voice2/
    async function findExistingVoice2Audio(expectedPrefix: string, id: string): Promise<string | null> {
      try {
        const res = await s3Client.send(new ListObjectsV2Command({
          Bucket: bucketName,
          Prefix: expectedPrefix,
        }));
        const files = res.Contents?.filter(c => c.Key && c.Key.startsWith(`${expectedPrefix}${id}-`));
        if (files && files.length > 0) {
           files.sort((a, b) => (b.LastModified?.getTime() || 0) - (a.LastModified?.getTime() || 0));
           return files[0].Key!;
        }
        return null;
      } catch (e) {
        return null;
      }
    }

    // Helper to check if file already exists in voices/
    async function fileExists(key: string): Promise<boolean> {
      try {
        await s3Client.send(new HeadObjectCommand({ Bucket: bucketName, Key: key }));
        return true;
      } catch (e) {
        return false;
      }
    }

    async function copyToLegacy(sourceKeyRaw: string, targetKeyRaw: string): Promise<boolean> {
      const sourceKey = sourceKeyRaw.replace(/^\/+/, '');
      const targetKey = targetKeyRaw.replace(/^\/+/, '');
      try {
        // If it already exists in legacy, don't copy again
        if (await fileExists(targetKey)) return true;

        await s3Client.send(new CopyObjectCommand({
          Bucket: bucketName,
          CopySource: encodeURI(`${bucketName}/${sourceKey}`),
          Key: targetKey,
        }));
        return true;
      } catch (e: any) {
        s3Errors++;
        return false;
      }
    }

    for await (const doc of cursor) {
      processed++;
      const qId = doc._id.toString();
      const legacyDoc = legacyQuestions.find((q: any) => q._id && q._id.$oid === qId);
      if (!legacyDoc) continue;
      
      let needsUpdate = false;
      const setUpdate: any = {};
      const viTrans = doc.translations?.vi;
      
      // 1. Restore Question Audio
      const legacyAudioKey = legacyDoc.audioKey;
      if (legacyAudioKey && typeof legacyAudioKey === 'string' && legacyAudioKey.startsWith('voices/')) {
        // Find if it exists in voice2/
        const voice2Prefix = `voice2/questions/${qId}/vi/`;
        const voice2Key = await findExistingVoice2Audio(voice2Prefix, qId);
        if (voice2Key) {
           const copied = await copyToLegacy(voice2Key, legacyAudioKey);
           if (copied && doc.audioKey !== legacyAudioKey) {
             setUpdate['audioKey'] = legacyAudioKey;
             needsUpdate = true;
           }
        } else {
           // Maybe it already exists in voices/? Update DB just in case
           if (await fileExists(legacyAudioKey.replace(/^\/+/, '')) && doc.audioKey !== legacyAudioKey) {
             setUpdate['audioKey'] = legacyAudioKey;
             needsUpdate = true;
           }
        }
      }

      // 2. Restore Options Audio
      if (legacyDoc.options && Array.isArray(legacyDoc.options)) {
        const reconstructedOptions = legacyDoc.options.map((opt: any) => {
          const newOpt = { ...opt };
          if (newOpt._id && newOpt._id.$oid) newOpt._id = new ObjectId(newOpt._id.$oid);
          return newOpt;
        });

        let optionsUpdated = false;
        for (let i = 0; i < legacyDoc.options.length; i++) {
          const legacyOpt = legacyDoc.options[i];
          const legacyOptAudioKey = legacyOpt.audioKey;
          if (legacyOptAudioKey && typeof legacyOptAudioKey === 'string' && legacyOptAudioKey.startsWith('voices/')) {
            const ansId = legacyOpt.key || String.fromCharCode(65 + i);
            const voice2Prefix = `voice2/questions/${qId}/vi/options/`;
            const voice2Key = await findExistingVoice2Audio(voice2Prefix, ansId);
            
            if (voice2Key) {
              await copyToLegacy(voice2Key, legacyOptAudioKey);
              optionsUpdated = true;
            } else if (await fileExists(legacyOptAudioKey.replace(/^\/+/, ''))) {
              optionsUpdated = true;
            }
          }
        }

        // Only update DB if the reconstructed options differ from current DB options, or if missing
        if (optionsUpdated || !doc.options) {
           setUpdate['options'] = reconstructedOptions;
           needsUpdate = true;
        }
      }

      if (needsUpdate) {
        operations.push({
          updateOne: {
            filter: { _id: doc._id },
            update: { $set: setUpdate },
          }
        });
        restored++;
      }

      if (operations.length >= BATCH_SIZE) {
        await collection.bulkWrite(operations, { ordered: false });
        operations = [];
        console.log(`Progress: Processed ${processed}, Restored ${restored}, Errors ${s3Errors}`);
      }
    }

    if (operations.length > 0) {
       await collection.bulkWrite(operations, { ordered: false });
    }
    console.log(`Completed! Total Processed: ${processed}, Total Restored: ${restored}, Total S3 Errors: ${s3Errors}`);
  } finally {
    await client.close();
  }
}
restoreLegacyS3Audio().catch(console.error);
