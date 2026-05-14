/**
 * scripts/sync-schemas.ts
 *
 * Syncs Mongoose schemas with the database:
 *   - Ensures collections are created for all registered models.
 *   - Synchronizes indexes defined in the schemas to the database.
 *
 * Run:
 *   npx ts-node -r tsconfig-paths/register scripts/sync-schemas.ts
 * 
 *-----------!!!!!!!!!!!!NOTE!!!!!!!!!!!-------------
 * ------> NÓ SẼ CHUYỂN LINK DATABASE TỪ MONGODB_URL NHỚ CHECK LẠI MONGODB_URL TRONG .env <--------
 * 
 * Requires MONGODB_URL in environment / .env
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';

async function syncSchemas() {
  console.log('Bootstrapping NestJS application context...');
  // Khởi tạo app context để load tất cả các module và schema đã đăng ký
  const app = await NestFactory.createApplicationContext(AppModule);
  
  console.log('Retrieving Mongoose connection...');
  // Lấy connection Mongoose từ NestJS
  const connection = app.get<Connection>(getConnectionToken());
  
  // Lấy danh sách tất cả các models đã được khởi tạo
  const modelNames = Object.keys(connection.models);
  console.log(`Found ${modelNames.length} registered models: ${modelNames.join(', ')}`);

  for (const modelName of modelNames) {
    const model = connection.models[modelName];
    try {
      console.log(`\nProcessing model: ${modelName}`);
      
      // 1. Tạo collection (Hữu ích khi cần tạo collection rỗng trước khi dùng transaction)
      console.log(` - Creating collection for ${modelName}...`);
      await model.createCollection().catch(err => {
        // Mã lỗi 48 của MongoDB nghĩa là collection đã tồn tại
        if (err.code === 48) {
          console.log(`   Collection ${modelName} already exists.`);
        } else {
          throw err;
        }
      });
      
      // 2. Đồng bộ các index được định nghĩa trong Schema xuống Database
      console.log(` - Syncing indexes for ${modelName}...`);
      await model.syncIndexes();
      console.log(`   Done for ${modelName}.`);
    } catch (error) {
      console.error(`[Error] processing ${modelName}:`, error);
    }
  }
  
  console.log('\n✅ All schemas have been successfully synced (collections created & indexes updated).');
  await app.close();
  process.exit(0);
}

syncSchemas().catch((err) => {
  console.error('\n❌ An error occurred during schema sync:', err);
  process.exit(1);
});
