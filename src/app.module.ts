import { CoursesModule } from './courses/courses.module';
import { TopicsModule } from './topics/topics.module';
import { LessonsModule } from './lessons/lessons.module';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { CacheModule } from '@nestjs/cache-manager';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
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
import { EssayModule } from './essays/essay.module';
import { AnnouncementModule } from './announcements/announcement.module';
import { DictionariesModule } from './dictionaries/dictionaries.module';
import { FlashcardModule } from './flashcards/flashcard.module';
import { RolesModule } from './roles/roles.module';
import { UserRoleModule } from './user-roles/user-role.module';
import { PermissionModule } from './permissions/permission.module';
import { UserModule } from './user/user.module';
import { WrongQuestionsModule } from './wrong-questions/wrong-questions.module';
import { BookmarksModule } from './bookmarks/bookmarks.module';
import { StorageModule } from './common/storage/storage.module';
import { RegistrationModule } from './registration/registration.module';
import { BannersModule } from './banners/banners.module';
import { VideoAdsModule } from './video-ads/video-ads.module';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { LoggerModule } from './common/logger/logger.module';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { MonitoringModule } from './common/monitoring/monitoring.module';
import { CustomExamsModule } from './custom-exams/custom-exams.module';

@Module({
  imports: [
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
      useFactory: (configService: ConfigService) => ({
        uri: configService.get<string>('MONGODB_URL'),
      }),
      inject: [ConfigService],
    }),
    LoggerModule.forRoot(),
    MonitoringModule,
    ScheduleModule.forRoot(),
    CoursesModule,
    TopicsModule,
    LessonsModule,
    AuthModule,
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
    CustomExamsModule,
  ],
  controllers: [AppController],
  // providers: [AppService, ReminderService],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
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
