import { Module } from '@nestjs/common';
import { AdminModule } from '@payments/admin/admin.module';
import { EmailNotificationService } from './email-notification.service';

@Module({
  imports: [AdminModule],
  providers: [EmailNotificationService],
  exports: [EmailNotificationService],
})
export class EmailNotificationModule {}
