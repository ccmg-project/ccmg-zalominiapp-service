// import { Injectable, Logger } from '@nestjs/common';
// import { Cron } from '@nestjs/schedule';
// import { UserRepository } from '../user/repositories/user.repository';
// import { ZaloService } from '../auth/services/zalo.service';

// @Injectable()
// export class ReminderService {
//   private readonly logger = new Logger(ReminderService.name);

//   constructor(
//     private readonly userRepository: UserRepository,
//     private readonly zaloService: ZaloService,
//   ) {}

//   // @Cron('0 9 * * *') // Run daily at 9:00 AM
//   @Cron('*/10 * * * * *') // Run every 10 seconds (for debugging)
//   async handleDailyReminder() {
//     this.logger.debug('Starting daily exam reminder...');
//     try {
//       const users = await this.userRepository.findAll();
//       this.logger.log(`Found ${users.length} users to remind.`);

//       for (const user of users) {
//         this.logger.log(`Thực hiện gửi thông báo cho: ${user.name}`);
//         await this.zaloService.sendExamReminder(user.zaloId, user.name);

//         // Rate limit của Zalo khoảng 5 req/s cho tin nhắn miễn phí
//         await new Promise((res) => setTimeout(res, 300));
//       }
//       this.logger.debug('Daily exam reminder completed.');
//     } catch (error) {
//       this.logger.error('Failed to send reminders', error);
//     }
//   }
// }
