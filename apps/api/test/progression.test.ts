import test from 'node:test';
import assert from 'node:assert/strict';
import { ProgressionService } from '../src/lessons/progression.service.js';
import type { Prisma } from '../src/generated/prisma/client.js';

function createMockTx(initial: {
  lifetimeGreenPoints: number;
  epMonthly: number;
  epMonthKey: string | null;
  greenPointBalance: number;
  streakCount: number;
  streakLastDate: Date | null;
  autoProtectStreak: boolean;
}) {
  const state = { ...initial };
  const tx = {
    user: {
      findUnique: async () => ({ id: 'u1', ...state }),
      update: async ({
        data,
      }: {
        data: {
          lifetimeGreenPoints: { increment: number };
          epMonthly: number;
          epMonthKey: string;
          greenPointBalance: { increment: number };
          streakCount?: number;
          streakLastDate?: Date;
        };
      }) => {
        state.lifetimeGreenPoints += data.lifetimeGreenPoints.increment;
        state.epMonthly = data.epMonthly;
        state.epMonthKey = data.epMonthKey;
        state.greenPointBalance += data.greenPointBalance.increment;
        if (data.streakCount !== undefined) state.streakCount = data.streakCount;
        if (data.streakLastDate !== undefined) {
          state.streakLastDate = data.streakLastDate;
        }
        return { id: 'u1', ...state };
      },
    },
    appConfig: {
      findUnique: async () => ({ key: 'streak_freeze_cost', value: 50 }),
    },
    gpTransaction: {
      create: async () => ({}),
    },
  };
  return { tx: tx as unknown as Prisma.TransactionClient, state };
}

test('ProgressionService awards EP without GP on lessons, increments streak, and auto-applies freeze', async () => {
  const service = new ProgressionService();
  const day1 = new Date('2026-11-25T10:00:00+01:00');
  const day1Evening = new Date('2026-11-25T21:00:00+01:00');
  const day2 = new Date('2026-11-26T09:00:00+01:00');
  const day4 = new Date('2026-11-28T09:00:00+01:00'); // Missed day 3 -> auto-freeze!

  const { tx, state } = createMockTx({
    lifetimeGreenPoints: 460,
    epMonthly: 100,
    epMonthKey: '2026-11',
    greenPointBalance: 100,
    streakCount: 0,
    streakLastDate: null,
    autoProtectStreak: true,
  });

  // First lesson -> streak 1, GP unchanged (100)
  const r1 = await service.awardPoints(tx, 'u1', 20, {
    countForStreak: true,
    now: day1,
  });
  assert.equal(r1.streakCount, 1);
  assert.equal(r1.gpBalance, 100);
  assert.equal(r1.rankedUp, false);

  // Same WAT day -> streak stays 1, rank-up to Sapling (480 + 30 = 510)
  const r2 = await service.awardPoints(tx, 'u1', 30, {
    countForStreak: true,
    now: day1Evening,
  });
  assert.equal(r2.streakCount, 1);
  assert.equal(r2.rankedUp, true);
  assert.equal(r2.rank.name, 'Sapling');

  // Next WAT day -> streak increments to 2
  const r3 = await service.awardPoints(tx, 'u1', 50, {
    countForStreak: true,
    now: day2,
  });
  assert.equal(r3.streakCount, 2);

  // Missed day 3 -> auto-freeze deducts 50 GP and preserves streak (increments to 3)
  const r4 = await service.awardPoints(tx, 'u1', 50, {
    countForStreak: true,
    now: day4,
  });
  assert.equal(r4.autoFreezeApplied, true);
  assert.equal(r4.streakCount, 3);
  assert.equal(state.greenPointBalance, 50);
  assert.equal(state.lifetimeGreenPoints, 610);
});
