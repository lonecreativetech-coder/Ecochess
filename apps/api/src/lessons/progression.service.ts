import { Injectable, NotFoundException } from '@nestjs/common';
import {
  watDayKey,
  watMonthKey,
  watTwoDaysAgoKey,
  watYesterdayKey,
} from '../common/time.js';
import {
  GpTransactionType,
  StreakFreezeStatus,
  type Prisma,
} from '../generated/prisma/client.js';
import { rankFor, type RankInfo } from '../users/ladder.js';

const DEFAULT_FREEZE_COST_GP = 50;

export interface ProgressionResult {
  epLifetime: number;
  epMonthly: number;
  gpBalance: number;
  lifetimeGreenPoints: number;
  greenPointBalance: number;
  streakCount: number;
  autoFreezeApplied: boolean;
  rank: RankInfo;
  rankedUp: boolean;
}

@Injectable()
export class ProgressionService {
  async awardPoints(
    tx: Prisma.TransactionClient,
    userId: string,
    epDelta: number,
    options: {
      countForStreak?: boolean;
      now?: Date;
      gpDelta?: number;
      gpType?: GpTransactionType;
      gpDescription?: string;
      gpReferenceId?: string;
    } = {},
  ): Promise<ProgressionResult> {
    if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === 'function') {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    }

    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException();
    }

    const now = options.now ?? new Date();
    const monthKey = watMonthKey(now);
    const activeMonthKey = watMonthKey(new Date());

    // Prevent backdated offline syncs from wiping out current-month EP
    const shouldUpdateMonthly =
      !user.epMonthKey || monthKey >= user.epMonthKey;
    const baseMonthly =
      user.epMonthKey === monthKey ? user.epMonthly : 0;

    let streakCount = user.streakCount;
    let streakLastDate = user.streakLastDate;
    let gpDelta = options.gpDelta ?? 0;
    let autoFreezeApplied = false;

    const isBackdatedBeforeLatest =
      streakLastDate !== null && now.getTime() < streakLastDate.getTime();

    if (options.countForStreak && !isBackdatedBeforeLatest) {
      const todayKey = watDayKey(now);
      const lastKey = streakLastDate ? watDayKey(streakLastDate) : null;

      if (lastKey === todayKey) {
        // Already completed an action in this 24h WAT window
      } else if (lastKey === watYesterdayKey(now)) {
        streakCount += 1;
        streakLastDate = now;
      } else if (
        lastKey === watTwoDaysAgoKey(now) &&
        user.autoProtectStreak &&
        streakCount > 0
      ) {
        // First consume any pre-purchased AVAILABLE StreakFreeze without charging GP again
        const availableFreeze =
          typeof (tx as { streakFreeze?: { findFirst?: unknown } }).streakFreeze
            ?.findFirst === 'function'
            ? await tx.streakFreeze.findFirst({
                where: {
                  userId,
                  status: StreakFreezeStatus.AVAILABLE,
                  expiresAt: { gt: now },
                },
                orderBy: { expiresAt: 'asc' },
              })
            : null;

        if (availableFreeze) {
          const consumed = await tx.streakFreeze.updateMany({
            where: {
              id: availableFreeze.id,
              status: StreakFreezeStatus.AVAILABLE,
            },
            data: {
              status: StreakFreezeStatus.USED,
              usedOnDate: now,
            },
          });
          if (consumed.count > 0) {
            autoFreezeApplied = true;
            streakCount += 1;
            streakLastDate = now;
          }
        }

        if (!autoFreezeApplied) {
          const costCfg = await tx.appConfig.findUnique({
            where: { key: 'streak_freeze_cost' },
          });
          const freezeCost =
            typeof costCfg?.value === 'number' && costCfg.value > 0
              ? costCfg.value
              : DEFAULT_FREEZE_COST_GP;

          if (user.greenPointBalance + gpDelta >= freezeCost) {
            gpDelta -= freezeCost;
            autoFreezeApplied = true;
            streakCount += 1;
            streakLastDate = now;
            await tx.gpTransaction.create({
              data: {
                userId,
                amount: -freezeCost,
                type: GpTransactionType.STREAK_FREEZE_SPEND,
                description: 'Auto-applied Streak Freeze',
              },
            });
          } else {
            streakCount = 1;
            streakLastDate = now;
          }
        }
      } else {
        streakCount = 1;
        streakLastDate = now;
      }
    }

    if (
      options.gpDelta &&
      options.gpDelta !== 0 &&
      options.gpType &&
      options.gpDescription
    ) {
      await tx.gpTransaction.create({
        data: {
          userId,
          amount: options.gpDelta,
          type: options.gpType,
          description: options.gpDescription,
          referenceId: options.gpReferenceId ?? null,
        },
      });
    }

    const prevRank = rankFor(user.lifetimeGreenPoints);
    const updated = await tx.user.update({
      where: { id: userId },
      data: {
        lifetimeGreenPoints: { increment: epDelta },
        ...(shouldUpdateMonthly && monthKey >= activeMonthKey
          ? { epMonthly: baseMonthly + epDelta, epMonthKey: monthKey }
          : shouldUpdateMonthly
            ? { epMonthly: baseMonthly + epDelta, epMonthKey: monthKey }
            : {}),
        greenPointBalance: { increment: gpDelta },
        ...(options.countForStreak && !isBackdatedBeforeLatest
          ? { streakCount, streakLastDate }
          : {}),
        ...(autoFreezeApplied ? { lastAutoFreezeDate: now } : {}),
      },
    });
    const nextRank = rankFor(updated.lifetimeGreenPoints);

    return {
      epLifetime: updated.lifetimeGreenPoints,
      epMonthly: updated.epMonthly,
      gpBalance: updated.greenPointBalance,
      lifetimeGreenPoints: updated.lifetimeGreenPoints,
      greenPointBalance: updated.greenPointBalance,
      streakCount: updated.streakCount,
      autoFreezeApplied,
      rank: nextRank,
      rankedUp: nextRank.tier > prevRank.tier,
    };
  }
}
