import { CacheModule } from '@nestjs/cache-manager';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { appConfigs } from './config';
import { AppClsModule } from './common/cls';
import { EventsModule } from './common/events';
import { IdempotencyModule } from './common/idempotency';
import { CommonJobsModule } from './common/jobs/common-jobs.module';
import { LoggerModule } from './common/logger/logger.module';
import { MonitoringModule } from './common/monitoring/monitoring.module';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { CommonSecurityModule } from './common/security/common-security.module';
import { SecurityThrottlerGuard } from './common/security/security-throttler.guard';
import { StorageModule } from './common/storage/storage.module';
import { AdminAuthModule } from './modules/admin-auth/admin-auth.module';
import { AnnouncementModule } from './modules/announcements/announcement.module';
import { ApprovalModule } from './modules/approval/approval.module';
import { AuthModule } from './modules/auth/auth.module';
import { BannersModule } from './modules/banners/banners.module';
import { BookmarksModule } from './modules/bookmarks/bookmarks.module';
import { CoursesModule } from './modules/courses/courses.module';
import { CustomExamsModule } from './modules/custom-exams/custom-exams.module';
import { DictionariesModule } from './modules/dictionaries/dictionaries.module';
import { EssayModule } from './modules/essays/essay.module';
import { ExamsModule } from './modules/exams/exams.module';
import { LessonsModule } from './modules/lessons/lessons.module';
import { NotificationModule } from './modules/notifications/notification.module';
import { PermissionModule } from './modules/permissions/permission.module';
import { QuestionModule } from './modules/questions/question.module';
import { RankingModule } from './modules/ranking/ranking.module';
import { RegistrationModule } from './modules/registration/registration.module';
import { RolesModule } from './modules/roles/roles.module';
import { TopicsModule } from './modules/topics/topics.module';
import { TtsAbbreviationsModule } from './modules/tts-abbreviations/tts-abbreviations.module';
import { UserRoleModule } from './modules/user-roles/user-role.module';
import { UserModule } from './modules/users/user.module';
import { VideoAdsModule } from './modules/video-ads/video-ads.module';
import { WrongQuestionsModule } from './modules/wrong-questions/wrong-questions.module';
import { CourseBuilderModule } from './modules/course-builder/course-builder.module';

@Module({
  imports: [
    AdminAuthModule,
    AnnouncementModule,
    ApprovalModule,
    AuthModule,
    BannersModule,
    BookmarksModule,
    CacheModule.register({
      isGlobal: true,
      ttl: 60000,
    }),
    AppClsModule,
    CommonJobsModule,
    CommonSecurityModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      cache: true,
      load: appConfigs,
    }),
    CoursesModule,
    CustomExamsModule,
    DictionariesModule,
    EssayModule,
    ExamsModule,
    EventsModule,
    IdempotencyModule,
    LessonsModule,
    LoggerModule.forRoot(),
    MonitoringModule,
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('database.runtime.uri'),
      }),
      inject: [ConfigService],
    }),
    MongooseModule.forRootAsync({
      connectionName: 'admin_users_db',
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('database.adminUser.uri') || configService.get<string>('database.runtime.uri'),
      }),
      inject: [ConfigService],
    }),
    NotificationModule,
    PermissionModule,
    QuestionModule,
    RankingModule,
    RegistrationModule,
    RolesModule,
    ScheduleModule.forRoot(),
    StorageModule,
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
    TopicsModule,
    TtsAbbreviationsModule,
    UserModule,
    UserRoleModule,
    VideoAdsModule,
    WrongQuestionsModule,
    CourseBuilderModule,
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
