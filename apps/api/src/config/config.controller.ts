import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { ok } from '../common/envelope.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LADDER } from '../users/ladder.js';

@Controller()
@UseGuards(AuthGuard)
export class ConfigController {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  @Get('config')
  async getConfig() {
    const rows = await this.prisma.appConfig.findMany();
    const map = new Map(rows.map((r) => [r.key, r.value]));

    return ok({
      tierThresholds: map.get('ladder_thresholds') ?? LADDER,
      streakFreezeCostGp: map.get('streak_freeze_cost') ?? 50,
      streakFreezeMaxHeld: map.get('streak_freeze_max') ?? 2,
      ecoscanGpPerLog: map.get('ecoscan_gp_per_log') ?? 20,
      ecoscanEpBonus: map.get('ecoscan_ep_bonus') ?? 10,
      ecoscanMaxSachetsPerLog: map.get('ecoscan_max_sachets') ?? 100,
      minActiveStudentsForSchoolBoard:
        map.get('min_active_students_school_board') ?? 5,
      noticeVersion: map.get('privacy_notice_version') ?? '1.0',
    });
  }

  @Get('schools')
  async listSchools() {
    const schools = await this.prisma.school.findMany({
      where: { isActive: true },
      include: {
        cohorts: {
          where: { isActive: true },
          select: { id: true, name: true, academicYear: true },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
    return ok(schools);
  }
}
