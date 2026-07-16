/**
 * migrate-course-builder-data.ts
 * 
 * Script này dùng để chuyển đổi kiểu dữ liệu của `draftDesignData` và `publishedDesignData`
 * từ dạng Object (JSON Object) sang dạng String trong Collection `course_builders`.
 * 
 * Cách chạy:
 * Dùng lệnh npm đã được thiết lập sẵn trong package.json:
 * npm run db:migrate-course-builder-data
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { CourseBuilderDocument, CourseBuilder } from '../src/modules/course-builder/schemas/course-builder.schema';

async function bootstrap() {
  // Khởi tạo context của ứng dụng NestJS để có thể truy cập vào Database và các Modules
  const app = await NestFactory.createApplicationContext(AppModule);
  
  // Lấy model CourseBuilder đã được inject từ Mongoose
  const courseBuilderModel = app.get<Model<CourseBuilderDocument>>(
    getModelToken(CourseBuilder.name),
  );

  console.log('Bắt đầu quá trình chuyển đổi dữ liệu CourseBuilder (từ Object sang String)...');

  try {
    // Tìm tất cả các dự án trong bảng course_builders
    const projects = await courseBuilderModel.find();
    let updatedCount = 0;

    for (const project of projects) {
      let isModified = false;

      // Kiểm tra xem trường draftDesignData có phải là object (kiểu cũ) hay không
      // Nếu phải, chuyển đổi toàn bộ object đó thành chuỗi JSON
      if (
        project.draftDesignData &&
        typeof project.draftDesignData === 'object'
      ) {
        // Cập nhật lại giá trị bằng chuỗi JSON
        project.draftDesignData = JSON.stringify(project.draftDesignData);
        isModified = true;
      }

      // Tương tự, kiểm tra trường publishedDesignData
      if (
        project.publishedDesignData &&
        typeof project.publishedDesignData === 'object'
      ) {
        project.publishedDesignData = JSON.stringify(
          project.publishedDesignData,
        );
        isModified = true;
      }

      // Nếu phát hiện dữ liệu cũ và đã được chuyển sang chuỗi, thực hiện lưu lại vào Database
      if (isModified) {
        await project.save();
        updatedCount++;
        console.log(`[Thành công] Đã chuyển đổi dự án: ${project.name} (ID: ${project._id})`);
      }
    }

    console.log(
      `\nHoàn tất quá trình migration! Tổng cộng đã cập nhật ${updatedCount} dự án.`,
    );
  } catch (error) {
    console.error('Đã xảy ra lỗi nghiêm trọng trong quá trình chuyển đổi:', error);
  } finally {
    // Luôn đảm bảo đóng kết nối ứng dụng để script có thể thoát thành công
    await app.close();
    process.exit(0);
  }
}

bootstrap();
