import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { LeaderboardScope, Role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DEFAULT_MIN_ACTIVE_STUDENTS = 5;

function parseScope(raw?: string): LeaderboardScope {
  if (!raw) return LeaderboardScope.INDIVIDUAL;
  const upper = raw.trim().toUpperCase();
  if (
    upper === LeaderboardScope.INDIVIDUAL ||
    upper === LeaderboardScope.SCHOOL ||
    upper === LeaderboardScope.COHORT
  ) {
    return upper;
  }
  throw new BadRequestException(
    'scope must be individual, school, or cohort.',
  );
}

function normalizePeriod(raw?: string): string {
  const v = raw?.trim().toLowerCase();
  if (v === 'monthly' || v === 'this_month') return 'monthly';
  return 'all_time';
}

@Injectable()
export class LeaderboardService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async recalculate(periodRaw = 'all_time'): Promise<void> {
    const period = normalizePeriod(periodRaw);
    const currentMonthKey = new Date().toISOString().slice(0, 7);

    const [students, cohorts, schools, minActiveCfg] = await Promise.all([
      this.prisma.user.findMany({
        where: { role: Role.STUDENT, deletedAt: null },
        select: {
          id: true,
          username: true,
          avatarId: true,
          cohortId: true,
          lifetimeGreenPoints: true,
          epMonthly: true,
          epMonthKey: true,
        },
      }),
      this.prisma.cohort.findMany({
        where: { isActive: true },
        select: { id: true, name: true, schoolId: true },
      }),
      this.prisma.school.findMany({
        where: { isActive: true },
        select: { id: true, name: true },
      }),
      this.prisma.appConfig.findUnique({
        where: { key: 'min_active_students_school_board' },
      }),
    ]);

    const minActive =
      typeof minActiveCfg?.value === 'number' && minActiveCfg.value > 0
        ? minActiveCfg.value
        : DEFAULT_MIN_ACTIVE_STUDENTS;

    const getEp = (s: (typeof students)[number]) =>
      period === 'monthly'
        ? s.epMonthKey === currentMonthKey
          ? s.epMonthly
          : 0
        : s.lifetimeGreenPoints;

    const sortedStudents = [...students].sort((a, b) => getEp(b) - getEp(a));

    const cohortStats = new Map<string, { total: number; active: number }>();
    for (const s of students) {
      if (!s.cohortId) continue;
      const ep = getEp(s);
      const cur = cohortStats.get(s.cohortId) ?? { total: 0, active: 0 };
      cur.total += ep;
      if (ep > 0) cur.active += 1;
      cohortStats.set(s.cohortId, cur);
    }

    const schoolStats = new Map<string, { total: number; active: number }>();
    for (const c of cohorts) {
      const cs = cohortStats.get(c.id);
      if (!cs) continue;
      const cur = schoolStats.get(c.schoolId) ?? { total: 0, active: 0 };
      cur.total += cs.total;
      cur.active += cs.active;
      schoolStats.set(c.schoolId, cur);
    }

    const sortedCohorts = cohorts
      .map((c) => {
        const st = cohortStats.get(c.id) ?? { total: 0, active: 0 };
        const avg = st.active > 0 ? Math.round(st.total / st.active) : 0;
        return {
          entityId: c.id,
          entityName: c.name,
          xpTotal: st.total,
          averageEp: avg,
          activeStudentCount: st.active,
        };
      })
      .sort((a, b) => b.averageEp - a.averageEp || b.xpTotal - a.xpTotal);

    const sortedSchools = schools
      .map((s) => {
        const st = schoolStats.get(s.id) ?? { total: 0, active: 0 };
        const avg = st.active > 0 ? Math.round(st.total / st.active) : 0;
        return {
          entityId: s.id,
          entityName: s.name,
          xpTotal: st.total,
          averageEp: avg,
          activeStudentCount: st.active,
        };
      })
      .filter((s) => s.activeStudentCount >= minActive)
      .sort((a, b) => b.averageEp - a.averageEp || b.xpTotal - a.xpTotal);

    const rows = [
      ...sortedStudents.map((s, i) => ({
        scope: LeaderboardScope.INDIVIDUAL,
        period,
        entityId: s.id,
        entityName: s.username ? `@${s.username}` : `player_${s.id.slice(0, 6)}`,
        avatarId: s.avatarId,
        xpTotal: getEp(s),
        averageEp: getEp(s),
        activeStudentCount: 1,
        rank: i + 1,
      })),
      ...sortedCohorts.map((c, i) => ({
        scope: LeaderboardScope.COHORT,
        period,
        entityId: c.entityId,
        entityName: c.entityName,
        avatarId: null,
        xpTotal: c.xpTotal,
        averageEp: c.averageEp,
        activeStudentCount: c.activeStudentCount,
        rank: i + 1,
      })),
      ...sortedSchools.map((s, i) => ({
        scope: LeaderboardScope.SCHOOL,
        period,
        entityId: s.entityId,
        entityName: s.entityName,
        avatarId: null,
        xpTotal: s.xpTotal,
        averageEp: s.averageEp,
        activeStudentCount: s.activeStudentCount,
        rank: i + 1,
      })),
    ];

    await this.prisma.$transaction(async (tx) => {
      await tx.leaderboardEntry.deleteMany({ where: { period } });
      if (rows.length > 0) {
        await tx.leaderboardEntry.createMany({ data: rows });
      }
    });
  }

  async getLeaderboard(
    rawScope?: string,
    rawPeriod?: string,
    rawPage?: string,
    rawPageSize?: string,
  ) {
    const scope = parseScope(rawScope);
    const period = normalizePeriod(rawPeriod);
    const page = Math.max(1, Number(rawPage) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(rawPageSize) || 25));

    await this.recalculate(period);

    const [totalCount, items] = await Promise.all([
      this.prisma.leaderboardEntry.count({ where: { scope, period } }),
      this.prisma.leaderboardEntry.findMany({
        where: { scope, period },
        orderBy: { rank: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items,
      updatedAt: items[0]?.updatedAt ?? null,
      meta: { page, pageSize, totalCount },
    };
  }

  async getMyRank(userId: string, rawPeriod?: string) {
    const period = normalizePeriod(rawPeriod);
    await this.recalculate(period);

    const [entry, user] = await Promise.all([
      this.prisma.leaderboardEntry.findUnique({
        where: {
          scope_period_entityId: {
            scope: LeaderboardScope.INDIVIDUAL,
            period,
            entityId: userId,
          },
        },
      }),
      this.prisma.user.findUnique({
        where: { id: userId },
        include: { cohort: { select: { id: true, schoolId: true } } },
      }),
    ]);

    const schoolEntry = user?.cohort?.schoolId
      ? await this.prisma.leaderboardEntry.findUnique({
          where: {
            scope_period_entityId: {
              scope: LeaderboardScope.SCHOOL,
              period,
              entityId: user.cohort.schoolId,
            },
          },
        })
      : null;

    return {
      individual: entry,
      school: schoolEntry,
    };
  }
}
