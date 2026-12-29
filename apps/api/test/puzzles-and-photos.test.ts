import test from 'node:test';
import assert from 'node:assert/strict';
import { unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { ForbiddenException } from '@nestjs/common';
import { PuzzlesService } from '../src/puzzles/puzzles.service.js';
import { ProgressionService } from '../src/lessons/progression.service.js';
import { WasteLogsService } from '../src/waste-logs/waste-logs.service.js';
import { Role } from '../src/generated/prisma/client.js';

test('PuzzlesService validates legal chess moves, SAN/coordinate checkmates, and rejects illegal moves', async () => {
  let solvedAlready = false;

  const mockPrisma = {
    puzzle: {
      findFirst: async ({ where }: { where: { id: string } }) =>
        where.id === 'fork-1'
          ? {
              id: 'fork-1',
              title: 'Find the Knight Fork',
              boardPosition: '2r3k1/5p1p/8/3N4/8/8/8/4K3 w - - 0 1',
              solution: ['Ne7+'],
              hintText: 'Fork g8 and c8',
              xpValue: 25,
              isActive: true,
            }
          : {
              id: 'mate-2',
              title: 'Back Rank Mate in 1',
              boardPosition: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1',
              solution: ['Ra8#'],
              hintText: 'Back rank',
              xpValue: 35,
              isActive: true,
            },
    },
    puzzleAttempt: {
      create: async () => ({}),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        puzzleAttempt: {
          findFirst: async () => (solvedAlready ? { id: 'prev' } : null),
          create: async () => {
            solvedAlready = true;
            return {};
          },
        },
        user: {
          findUnique: async () => ({
            id: 'u1',
            lifetimeGreenPoints: 100,
            epMonthly: 50,
            epMonthKey: '2026-12',
            greenPointBalance: 20,
            streakCount: 1,
            streakLastDate: null,
            autoProtectStreak: true,
          }),
          findUniqueOrThrow: async () => ({
            id: 'u1',
            lifetimeGreenPoints: 125,
            epMonthly: 75,
            greenPointBalance: 20,
            streakCount: 1,
          }),
          update: async ({ data }: { data: { lifetimeGreenPoints: { increment: number } } }) => ({
            lifetimeGreenPoints: 100 + data.lifetimeGreenPoints.increment,
            epMonthly: 75,
            greenPointBalance: 20,
            streakCount: 1,
          }),
        },
        appConfig: { findUnique: async () => null },
      }),
  };

  const service = new PuzzlesService(mockPrisma as never, new ProgressionService());

  // Illegal knight teleport rejected
  const illegal = await service.attemptPuzzle('u1', 'fork-1', ['Nd5-a8']);
  assert.equal(illegal.correct, false);

  // Genuine legal Knight Fork Ne7+ accepted and awards EP once
  const solvedFork = await service.attemptPuzzle('u1', 'fork-1', ['Ne7+']);
  assert.equal(solvedFork.correct, true);
  assert.equal(solvedFork.epAwarded, 25);

  // Coordinate form Ra1-a8 resolves via chess.js to Ra8# (already solved mock flag reset for mate-2)
  solvedAlready = false;
  const solvedMate = await service.attemptPuzzle('u1', 'mate-2', ['Ra1-a8']);
  assert.equal(solvedMate.correct, true);
  assert.equal(solvedMate.epAwarded, 35);
});

test('WasteLogsService.getAuthorizedPhoto enforces owner and cohort-facilitator access', async () => {
  let savedRef = '';
  const minimalJpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xda, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9,
  ]);

  const mockPrisma = {
    user: {
      findUnique: async () => ({ id: 'stu-a', cohortId: 'cohort-a', deletedAt: null }),
    },
    consentRecord: { findFirst: async () => ({ id: 'c1' }) },
    appConfig: { findUnique: async () => ({ value: 100 }) },
    cohortFacilitator: {
      findUnique: async ({ where }: { where: { cohortId_userId: { userId: string } } }) =>
        where.cohortId_userId.userId === 'fac-a' ? { cohortId: 'cohort-a' } : null,
    },
    wasteLogEntry: {
      findUnique: async () => ({
        id: 'wl-1',
        userId: 'stu-a',
        cohortId: 'cohort-a',
        photoRef: savedRef,
      }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        wasteLogEntry: {
          create: async ({ data }: { data: { photoRef: string } }) => {
            savedRef = data.photoRef;
            return { id: 'wl-1', ...data };
          },
        },
        auditLog: { create: async () => ({}) },
      }),
  };

  const service = new WasteLogsService(mockPrisma as never, new ProgressionService());
  await service.submit('stu-a', 3, {
    buffer: minimalJpeg,
    mimetype: 'image/jpeg',
    size: minimalJpeg.length,
    originalname: 'sachet.jpg',
  });

  try {
    // Authorized: owning student + Cohort A facilitator
    const ownerPhoto = await service.getAuthorizedPhoto('stu-a', Role.STUDENT, 'wl-1');
    assert.equal(ownerPhoto.mimeType, 'image/jpeg');

    const facPhoto = await service.getAuthorizedPhoto('fac-a', Role.FACILITATOR, 'wl-1');
    assert.equal(facPhoto.mimeType, 'image/jpeg');

    // Unauthorized: another student, cross-cohort facilitator, and CONTENT_ADMIN
    await assert.rejects(
      () => service.getAuthorizedPhoto('stu-b', Role.STUDENT, 'wl-1'),
      ForbiddenException,
    );
    await assert.rejects(
      () => service.getAuthorizedPhoto('fac-b', Role.FACILITATOR, 'wl-1'),
      ForbiddenException,
    );
    await assert.rejects(
      () => service.getAuthorizedPhoto('adm-c', Role.CONTENT_ADMIN, 'wl-1'),
      ForbiddenException,
    );
  } finally {
    if (savedRef) {
      await unlink(join(process.cwd(), 'uploads', 'waste-logs', basename(savedRef))).catch(() => {});
    }
  }
});
