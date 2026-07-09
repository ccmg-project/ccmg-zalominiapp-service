/**
 * Migrates all legacy audio keys in the database to the new `voice2/questions/{id}/{lang}/` S3 structure.
 * Copies the physical files on S3 to the new path, updates the MongoDB records, and deletes the old S3 files.
 * Handles both multilingual structure (`translations`) and legacy structure (`audioKey`, `options`).
 *
 * How to run:
 *   npm run db:migrate-s3-audio-paths
 */
import { MongoClient, AnyBulkWriteOperation, Document as MongoDocument } from 'mongodb';
import { S3Client, CopyObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { randomUUID } from 'crypto';
import * as dotenv from 'dotenv';

dotenv.config();

const BATCH_SIZE = 50;

async function migrateS3AudioPaths() {
  const uri = process.env.MONGODB_URL;
  if (!uri) throw new Error('MONGODB_URL is required');

  const bucketName = process.env.AWS_S3_BUCKET || '';
  if (!bucketName) throw new Error('AWS_S3_BUCKET is required');

  const s3Client = new S3Client({
    region: process.env.AWS_REGION || 'ap-southeast-2',
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID || '',
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY || '',
    },
  });

  const client = new MongoClient(uri);
  
  let processed = 0;
  let migrated = 0;
  let s3Errors = 0;

  try {
    await client.connect();
    console.log('Connected to MongoDB');
    
    const collection = client.db().collection('questions');
    
    // We iterate over all questions that have either translations or legacy audio fields
    const cursor = collection.find({
      $or: [
        { "translations": { $exists: true } },
        { "audioKey": { $exists: true, $nin: [null, ""] } },
        { "options.audioKey": { $exists: true, $nin: [null, ""] } }
      ]
    });
    
    let operations: AnyBulkWriteOperation<MongoDocument>[] = [];

    for await (const doc of cursor) {
      processed++;
      const qId = doc._id.toString();
      let needsUpdate = false;
      const setUpdate: any = {};
      const s3OpCache = new Map<string, string>(); // oldKey -> newKey or 'error'

      async function findExistingMovedAudio(expectedPrefix: string, id: string): Promise<string | null> {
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

      async function moveAudio(oldKeyRaw: string, lang: string, type: 'question' | 'option', answerId?: string): Promise<string | null> {
        const oldKey = oldKeyRaw.replace(/^\/+/, '');
        if (!oldKey) return null;
        
        const expectedPrefix = type === 'question' 
          ? `voice2/questions/${qId}/${lang}/` 
          : `voice2/questions/${qId}/${lang}/options/`;
          
        if (oldKey.startsWith(expectedPrefix)) return oldKey;
        
        if (s3OpCache.has(oldKey)) {
          const cached = s3OpCache.get(oldKey);
          return cached === 'error' ? null : (cached || null);
        }

        const newKey = type === 'question'
          ? `${expectedPrefix}${qId}-${randomUUID()}.mp3`
          : `${expectedPrefix}${answerId}-${randomUUID()}.mp3`;
          
        try {
          await s3Client.send(new CopyObjectCommand({
            Bucket: bucketName,
            CopySource: encodeURI(`${bucketName}/${oldKey}`),
            Key: newKey,
          }));
          // Đã gỡ lệnh DeleteObjectCommand để giữ lại file ở cấu trúc cũ (voices/)
          s3OpCache.set(oldKey, newKey);
          return newKey;
        } catch (e: any) {
          const existing = await findExistingMovedAudio(expectedPrefix, type === 'question' ? qId : answerId!);
          if (existing) {
             s3OpCache.set(oldKey, existing);
             return existing;
          }
          console.error(`[${type}] S3 Copy failed for ${oldKey}: ${e.message}`);
          s3Errors++;
          s3OpCache.set(oldKey, 'error');
          return null;
        }
      }

      // 1. Handle Multilingual translations
      const translations = doc.translations;
      if (translations && typeof translations === 'object') {
        for (const [lang, trans] of Object.entries(translations)) {
          if (!trans || typeof trans !== 'object') continue;
          const translation = trans as any;

          // Check Question Audio
          if (translation.audioKey && typeof translation.audioKey === 'string') {
            const newKey = await moveAudio(translation.audioKey, lang, 'question');
            if (newKey && newKey !== translation.audioKey.replace(/^\/+/, '')) {
              setUpdate[`translations.${lang}.audioKey`] = newKey;
              needsUpdate = true;
            }
          }

          // Check Options Audio
          if (translation.answers && Array.isArray(translation.answers)) {
            const answers = [...translation.answers];
            let answersUpdated = false;

            for (let i = 0; i < answers.length; i++) {
              const answer = answers[i];
              if (answer.audioKey && typeof answer.audioKey === 'string') {
                const answerId = answer.id || String.fromCharCode(65 + i);
                const newKey = await moveAudio(answer.audioKey, lang, 'option', answerId);
                if (newKey && newKey !== answer.audioKey.replace(/^\/+/, '')) {
                  answers[i].audioKey = newKey;
                  answersUpdated = true;
                }
              }
            }

            if (answersUpdated) {
              setUpdate[`translations.${lang}.answers`] = answers;
              needsUpdate = true;
            }
          }
        }
      }

      // 2. Handle Legacy fields (assume implicitly 'vi' language)
      if (doc.audioKey && typeof doc.audioKey === 'string') {
        const newKey = await moveAudio(doc.audioKey, 'vi', 'question');
        if (newKey && newKey !== doc.audioKey.replace(/^\/+/, '')) {
          setUpdate['audioKey'] = newKey;
          needsUpdate = true;
        }
      }

      if (doc.options && Array.isArray(doc.options)) {
        const options = [...doc.options];
        let optionsUpdated = false;
        
        for (let i = 0; i < options.length; i++) {
          const option = options[i];
          if (option.audioKey && typeof option.audioKey === 'string') {
            const answerId = option.key || option.id || String.fromCharCode(65 + i);
            const newKey = await moveAudio(option.audioKey, 'vi', 'option', answerId);
            if (newKey && newKey !== option.audioKey.replace(/^\/+/, '')) {
              options[i].audioKey = newKey;
              optionsUpdated = true;
            }
          }
        }
        
        if (optionsUpdated) {
          setUpdate['options'] = options;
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
        migrated++;
      }

      if (operations.length >= BATCH_SIZE) {
        await collection.bulkWrite(operations, { ordered: false });
        operations = [];
        console.log(`Progress: Processed ${processed}, Migrated ${migrated}, Errors ${s3Errors}`);
      }
    }

    if (operations.length > 0) {
       await collection.bulkWrite(operations, { ordered: false });
       console.log(`Final batch applied.`);
    }

    console.log(`Completed! Total Processed: ${processed}, Total Migrated: ${migrated}, Total S3 Errors: ${s3Errors}`);
  } finally {
    await client.close();
  }
}

migrateS3AudioPaths().catch((error) => {
  console.error("Fatal Error:", error);
  process.exitCode = 1;
});
