import { CoursesModule } from './courses/courses.module';
import { CoursesController } from './courses/courses.controller';
import { Module } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from './auth/auth.module';
import { ScheduleModule } from '@nestjs/schedule';
// import { ReminderService } from './services/ReminderService';
import { NotificationModule } from './notifications/notification.module';
import { QuestionModule } from './question/question.module';
import { ExamsModule } from './exams/exams.module';
import { EssayModule } from './essay/essay.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { DictionariesModule } from './dictionaries/dictionaries.module';

@Module({
  imports: [
        CoursesModule, 
    CacheModule.register({
      isGlobal: true,
      ttl: 60000,
    }),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 100,
      },
    ]),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URL'),
      }),
      inject: [ConfigService],
    }),
    AuthModule,
    ScheduleModule.forRoot(),
    NotificationModule,
    QuestionModule,
    ExamsModule,
    EssayModule,
    AnnouncementsModule,
    DictionariesModule,
  ],
  controllers: [CoursesController, AppController],
  // providers: [AppService, ReminderService],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
