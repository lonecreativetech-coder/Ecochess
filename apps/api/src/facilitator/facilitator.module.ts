import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { LessonsModule } from '../lessons/lessons.module.js';
import { FacilitatorController } from './facilitator.controller.js';
import { FacilitatorService } from './facilitator.service.js';

@Module({
  imports: [AuthModule, LessonsModule],
  controllers: [FacilitatorController],
  providers: [FacilitatorService],
  exports: [FacilitatorService],
})
export class FacilitatorModule {}
