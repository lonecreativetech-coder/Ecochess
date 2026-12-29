import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { watMonthKey } from '../common/time.js';
import { LeaderboardScope, Role } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DEFAULT_MIN_ACTIVE_STUDENTS = 5;
const LEADERBOARD_CACHE_TTL_MS = 30_000;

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
  private readonly lastCalculatedAt = new Map<string, number>();
  private readonly inFlightRecalc = new Map<string, Promise<void>>();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  invalidateCache(): void {
    this.lastCalculatedAt.clear();
  }

  private async ensureFresh(periodRaw: string): Promise<void> {
    const period = normalizePeriod(periodRaw);
    const last = this.lastCalculatedAt.get(period) ?? 0;
    if (Date.now() - last < LEADERBOARD_CACHE_TTL_MS) {
      return;
    }

    let pending = this.inFlightRecalc.get(period);
    if (!pending) {
      pending = this.recalculate(period).finally(() => {
        this.inFlightRecalc.delete(period);
      });
      this.inFlightRecalc.set(period, pending);
    }
    await pending;
  }

  async recalculate(periodRaw = 'all_time'): Promise<void> {
    const period = normalizePeriod(periodRaw);
    const currentMonthKey = watMonthKey(new Date());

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

    const sortedStudents = [...students].sort(
      (a, b) =>
        getEp(b) - getEp(a) ||
        (a.username ?? a.id).localeCompare(b.username ?? b.id),
    );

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
      .sort(
        (a, b) =>
          b.averageEp - a.averageEp ||
          b.xpTotal - a.xpTotal ||
          a.entityName.localeCompare(b.entityName),
      );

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
      .sort(
        (a, b) =>
          b.averageEp - a.averageEp ||
          b.xpTotal - a.xpTotal ||
          a.entityName.localeCompare(b.entityName),
      );

    // Dense competition rank (1, 1, 3...) for equal points
    let prevStudentEp: number | null = null;
    let prevStudentRank = 1;
    const studentRows = sortedStudents.map((s, i) => {
      const ep = getEp(s);
      const rank = prevStudentEp === ep ? prevStudentRank : i + 1;
      prevStudentEp = ep;
      prevStudentRank = rank;
      return {
        scope: LeaderboardScope.INDIVIDUAL,
        period,
        entityId: s.id,
        entityName: s.username ? `@${s.username}` : `player_${s.id.slice(0, 6)}`,
        avatarId: s.avatarId,
        xpTotal: ep,
        averageEp: ep,
        activeStudentCount: 1,
        rank,
      };
    });

    const rows = [
      ...studentRows,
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
      if (typeof (tx as { $executeRaw?: unknown }).$executeRaw === 'function') {
        const lockKey = period === 'monthly' ? 910001 : 910002;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${lockKey})`;
      }
      await tx.leaderboardEntry.deleteMany({ where: { period } });
      if (rows.length > 0) {
        await tx.leaderboardEntry.createMany({ data: rows });
      }
    });

    this.lastCalculatedAt.set(period, Date.now());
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

    await this.ensureFresh(period);

    const [totalCount, items] = await Promise.all([
      this.prisma.leaderboardEntry.count({ where: { scope, period } }),
      this.prisma.leaderboardEntry.findMany({
        where: { scope, period },
        orderBy: [{ rank: 'asc' }, { entityName: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    return {
      items,
      updatedAt: items[0]?.updatedAt ?? null,
      meta: {
        scope,
        period,
        page,
        pageSize,
        totalCount,
      },
    };
  }

  async getMyRank(userId: string, rawPeriod?: string) {
    const period = normalizePeriod(rawPeriod);
    await this.ensureFresh(period);

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { cohort: { select: { schoolId: true } } },
    });

    const [individual, school] = await Promise.all([
      this.prisma.leaderboardEntry.findUnique({
        where: {
          scope_period_entityId: {
            scope: LeaderboardScope.INDIVIDUAL,
            period,
            entityId: userId,
          },
        },
      }),
      user?.cohort?.schoolId
        ? this.prisma.leaderboardEntry.findUnique({
            where: {
              scope_period_entityId: {
                scope: LeaderboardScope.SCHOOL,
                period,
                entityId: user.cohort.schoolId,
              },
            },
          })
        : Promise.resolve(null),
    ]);

    return {
      period,
      individual,
      school,
    };
  }
}
