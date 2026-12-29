import test from 'node:test';
import assert from 'node:assert/strict';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { AuthService } from '../src/auth/auth.service.js';
import { LeaderboardService } from '../src/leaderboard/leaderboard.service.js';
import { ProgressionService } from '../src/lessons/progression.service.js';
import { StoreService } from '../src/store/store.service.js';
import { WasteLogsService } from '../src/waste-logs/waste-logs.service.js';
import { Role, StreakFreezeStatus, WasteLogStatus } from '../src/generated/prisma/client.js';

test('LeaderboardService deduplicates concurrent recalculate calls and uses competition tie ranking', async () => {
  let deleteCalls = 0;
  let insertedRows: Array<{ entityId: string; rank: number; xpTotal: number }> = [];

  const mockPrisma = {
    user: {
      findMany: async () => [
        { id: 'u1', username: 'Ada', avatarId: 'beaver_1', cohortId: 'c1', lifetimeGreenPoints: 200, epMonthly: 100, epMonthKey: '2026-12' },
        { id: 'u2', username: 'Bola', avatarId: 'beaver_1', cohortId: 'c1', lifetimeGreenPoints: 200, epMonthly: 100, epMonthKey: '2026-12' },
        { id: 'u3', username: 'Chidi', avatarId: 'beaver_1', cohortId: 'c1', lifetimeGreenPoints: 100, epMonthly: 50, epMonthKey: '2026-12' },
      ],
      findUnique: async () => ({ id: 'u1', cohort: { schoolId: 's1' } }),
    },
    cohort: { findMany: async () => [{ id: 'c1', name: 'Cohort A', schoolId: 's1' }] },
    school: { findMany: async () => [{ id: 's1', name: 'Festard' }] },
    appConfig: { findUnique: async () => null },
    $transaction: async (fn: (tx: unknown) => Promise<void>) =>
      fn({
        leaderboardEntry: {
          deleteMany: async () => {
            deleteCalls += 1;
            await new Promise((r) => setTimeout(r, 15));
          },
          createMany: async ({ data }: { data: typeof insertedRows }) => {
            insertedRows = data;
          },
        },
      }),
    leaderboardEntry: {
      count: async () => 3,
      findMany: async () => insertedRows.filter((r) => 'avatarId' in r),
      findUnique: async () => insertedRows[0] ?? null,
    },
  };

  const service = new LeaderboardService(mockPrisma as never);

  // Fire parallel GETs simultaneously
  await Promise.all([
    service.getLeaderboard('individual', 'all_time'),
    service.getMyRank('u1', 'all_time'),
  ]);

  assert.equal(deleteCalls, 1);
  const individual = insertedRows.slice(0, 3);
  assert.deepEqual(
    individual.map((r) => r.rank),
    [1, 1, 3],
  );
});

test('ProgressionService consumes AVAILABLE StreakFreeze before spending GP and ignores backdated streak regressions', async () => {
  const freezeUpdateCalls: Array<Record<string, unknown>> = [];
  const gpTxCreates: Array<Record<string, unknown>> = [];
  const state = {
    lifetimeGreenPoints: 500,
    epMonthly: 200,
    epMonthKey: '2026-12',
    greenPointBalance: 80,
    streakCount: 4,
    streakLastDate: new Date('2026-12-08T12:00:00+01:00'),
    autoProtectStreak: true,
  };

  const mockTx = {
    user: {
      findUnique: async () => ({ id: 'u1', ...state }),
      update: async ({ data }: { data: Record<string, unknown> }) => {
        state.lifetimeGreenPoints += (data.lifetimeGreenPoints as { increment: number }).increment;
        state.greenPointBalance += (data.greenPointBalance as { increment: number }).increment;
        if (typeof data.streakCount === 'number') state.streakCount = data.streakCount;
        if (data.streakLastDate instanceof Date) state.streakLastDate = data.streakLastDate;
        return { id: 'u1', ...state };
      },
    },
    streakFreeze: {
      findFirst: async () => ({
        id: 'freeze-1',
        status: StreakFreezeStatus.AVAILABLE,
        expiresAt: new Date('2026-12-20T00:00:00Z'),
      }),
      updateMany: async (args: Record<string, unknown>) => {
        freezeUpdateCalls.push(args);
        return { count: 1 };
      },
    },
    appConfig: { findUnique: async () => null },
    gpTransaction: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        gpTxCreates.push(data);
        return data;
      },
    },
  };

  const progression = new ProgressionService();
  // Missed 2026-12-09 -> completing 2026-12-10 should consume held freeze, NOT deduct GP!
  const res = await progression.awardPoints(mockTx as never, 'u1', 50, {
    countForStreak: true,
    now: new Date('2026-12-10T10:00:00+01:00'),
  });

  assert.equal(res.autoFreezeApplied, true);
  assert.equal(res.streakCount, 5);
  assert.equal(res.greenPointBalance, 80); // untouched!
  assert.equal(freezeUpdateCalls.length, 1);
  assert.equal(gpTxCreates.length, 0);

  // Backdated offline completion (Dec 01) must NOT reset Dec 10 streakCount=5
  const backdated = await progression.awardPoints(mockTx as never, 'u1', 25, {
    countForStreak: true,
    now: new Date('2026-12-01T10:00:00+01:00'),
  });
  assert.equal(backdated.streakCount, 5);
  assert.equal(state.epMonthKey, '2026-12');
});

test('StoreService logs GP transaction and blocks insufficient GP atomically', async () => {
  const gpLogs: Array<Record<string, unknown>> = [];
  let balance = 60;

  const mockPrisma = {
    appConfig: { findUnique: async () => ({ value: 50 }) },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        user: {
          findUnique: async () => ({ id: 'u1', deletedAt: null, greenPointBalance: balance }),
          updateMany: async ({ where }: { where: { greenPointBalance: { gte: number } } }) => {
            if (balance < where.greenPointBalance.gte) return { count: 0 };
            balance -= where.greenPointBalance.gte;
            return { count: 1 };
          },
        },
        streakFreeze: {
          count: async () => 0,
          create: async () => ({ id: 'f1', status: StreakFreezeStatus.AVAILABLE }),
        },
        gpTransaction: {
          create: async ({ data }: { data: Record<string, unknown> }) => {
            gpLogs.push(data);
            return data;
          },
        },
      }),
  };

  const store = new StoreService(mockPrisma as never);
  const bought = await store.buyStreakFreeze('u1');
  assert.equal(bought.greenPointBalance, 10);
  assert.equal(gpLogs.length, 1);
  assert.equal(gpLogs[0].amount, -50);

  await assert.rejects(() => store.buyStreakFreeze('u1'), BadRequestException);
});

test('WasteLogsService.review rejects concurrent double-review inside transaction', async () => {
  const mockPrisma = {
    wasteLogEntry: {
      findUnique: async () => ({
        id: 'wl-1',
        userId: 'u1',
        cohortId: 'c1',
        bagCount: 2,
        status: WasteLogStatus.PENDING,
      }),
    },
    cohortFacilitator: {
      findUnique: async () => ({ cohortId: 'c1', userId: 'fac-1' }),
    },
    appConfig: { findUnique: async () => ({ value: 20 }) },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        wasteLogEntry: {
          // Simulate another worker already claiming PENDING -> count 0
          updateMany: async () => ({ count: 0 }),
        },
      }),
  };

  const service = new WasteLogsService(mockPrisma as never, new ProgressionService());
  await assert.rejects(
    () => service.review('fac-1', Role.FACILITATOR, 'wl-1', 'approved'),
    ConflictException,
  );
});

test('AuthService.joinCohort enforces atomic SINGLE_USE join code claim', async () => {
  const mockPrisma = {
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        joinCode: {
          findUnique: async () => ({
            id: 'jc-1',
            cohortId: 'c1',
            type: 'SINGLE_USE',
            maxUses: 1,
            currentUses: 0,
            isActive: true,
            expiresAt: new Date(Date.now() + 60_000),
            cohort: { id: 'c1', name: 'Cohort A', isActive: true, school: { id: 's1', name: 'School' } },
          }),
          // Concurrent caller already consumed the single use -> count 0
          updateMany: async () => ({ count: 0 }),
        },
      }),
  };

  const auth = new AuthService({} as never, mockPrisma as never, {} as never);
  await assert.rejects(
    () => auth.joinCohort('u1', 'FEST-2026'),
    BadRequestException,
  );
});
