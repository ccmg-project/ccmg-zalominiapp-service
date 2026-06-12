import { CoursesModule } from './modules/courses/courses.module';
import { TopicsModule } from './modules/topics/topics.module';
import { LessonsModule } from './modules/lessons/lessons.module';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { appConfigs } from './config';
import { AuthModule } from './modules/auth/auth.module';
import { AdminAuthModule } from './modules/admin-auth/admin-auth.module';
import { ScheduleModule } from '@nestjs/schedule';
// import { ReminderService } from './services/ReminderService';
import { NotificationModule } from './modules/notifications/notification.module';
import { QuestionModule } from './modules/question/question.module';
import { ExamsModule } from './modules/exams/exams.module';
import { EssayModule } from './modules/essays/essay.module';
import { AnnouncementModule } from './modules/announcements/announcement.module';
import { DictionariesModule } from './modules/dictionaries/dictionaries.module';
import { FlashcardModule } from './modules/flashcards/flashcard.module';
import { RolesModule } from './modules/roles/roles.module';
import { UserRoleModule } from './modules/user-roles/user-role.module';
import { PermissionModule } from './modules/permissions/permission.module';
import { UserModule } from './modules/user/user.module';
import { WrongQuestionsModule } from './modules/wrong-questions/wrong-questions.module';
import { BookmarksModule } from './modules/bookmarks/bookmarks.module';
import { StorageModule } from './common/storage/storage.module';
import { RegistrationModule } from './modules/registration/registration.module';
import { BannersModule } from './modules/banners/banners.module';
import { VideoAdsModule } from './modules/video-ads/video-ads.module';
import { TtsAbbreviationsModule } from './modules/tts-abbreviations/tts-abbreviations.module';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { LoggerModule } from './common/logger/logger.module';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { MonitoringModule } from './common/monitoring/monitoring.module';
import { CustomExamsModule } from './modules/custom-exams/custom-exams.module';
import { CommonSecurityModule } from './common/security/common-security.module';
import { SecurityThrottlerGuard } from './common/security/security-throttler.guard';
import { CommonJobsModule } from './common/jobs/common-jobs.module';
import { ApprovalModule } from './modules/approval/approval.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      cache: true,
      load: appConfigs,
    }),
    CacheModule.register({
      isGlobal: true,
      ttl: 60000,
    }),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => [
        {
          ttl: configService.get<number>('security.throttler.ttl') ?? 60000,
          limit: configService.get<number>('security.throttler.limit') ?? 100,
        },
      ],
    }),

    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('database.runtime.uri'),
      }),
      inject: [ConfigService],
    }),
    LoggerModule.forRoot(),
    CommonSecurityModule,
    CommonJobsModule,
    ApprovalModule,
    MonitoringModule,
    ScheduleModule.forRoot(),
    CoursesModule,
    TopicsModule,
    LessonsModule,
    AuthModule,
    AdminAuthModule,
    UserModule,
    NotificationModule,
    QuestionModule,
    ExamsModule,
    EssayModule,
    AnnouncementModule,
    DictionariesModule,
    FlashcardModule,
    RolesModule,
    UserRoleModule,
    PermissionModule,
    WrongQuestionsModule,
    BookmarksModule,
    StorageModule,
    RegistrationModule,
    BannersModule,
    VideoAdsModule,
    TtsAbbreviationsModule,
    CustomExamsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: SecurityThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: LoggingInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
