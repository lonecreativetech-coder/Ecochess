import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ConfigController } from './config.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [ConfigController],
})
export class ConfigModule {}
