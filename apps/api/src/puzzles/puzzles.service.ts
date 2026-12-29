import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Chess } from 'chess.js';
import { ProgressionService } from '../lessons/progression.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rankFor } from '../users/ladder.js';

function playFlexibleMove(chess: Chess, rawMove: string): string | null {
  const token = rawMove.trim();
  try {
    const m = chess.move(token);
    if (m) return m.san;
  } catch {
    // Fallback: coordinate format like "Ra1-a8#" or "e2-e4" or "e7-e8=Q"
  }

  const coordMatch = token.match(
    /^[KQRBN]?([a-h][1-8])-([a-h][1-8])(?:=([QRBN]))?[+#]?$/i,
  );
  if (!coordMatch) return null;

  const [, from, to, promo] = coordMatch;
  try {
    const m = chess.move({
      from: from.toLowerCase(),
      to: to.toLowerCase(),
      ...(promo ? { promotion: promo.toLowerCase() as 'q' | 'r' | 'b' | 'n' } : {}),
    });
    return m ? m.san : null;
  } catch {
    return null;
  }
}

function validatePuzzleMoves(
  fen: string,
  expectedMoves: string[],
  submittedMoves: string[],
): boolean {
  if (expectedMoves.length === 0 || submittedMoves.length !== expectedMoves.length) {
    return false;
  }

  const expectedGame = new Chess(fen);
  const expectedSan: string[] = [];
  for (const m of expectedMoves) {
    const san = playFlexibleMove(expectedGame, m);
    if (!san) return false;
    expectedSan.push(san);
  }

  const submittedGame = new Chess(fen);
  const submittedSan: string[] = [];
  for (const m of submittedMoves) {
    const san = playFlexibleMove(submittedGame, m);
    if (!san) return false;
    submittedSan.push(san);
  }

  return expectedSan.every((san, idx) => san === submittedSan[idx]);
}

@Injectable()
export class PuzzlesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ProgressionService) private readonly progression: ProgressionService,
  ) {}

  async listPuzzles(userId: string, rawDifficulty?: string) {
    let maxTier: number | undefined;
    if (rawDifficulty !== undefined && rawDifficulty !== '') {
      const parsed = Number(rawDifficulty);
      if (!Number.isInteger(parsed) || parsed < 1) {
        throw new BadRequestException('difficulty must be a positive integer.');
      }
      maxTier = parsed;
    }

    const [puzzles, solvedAttempts] = await Promise.all([
      this.prisma.puzzle.findMany({
        where: {
          isActive: true,
          ...(maxTier !== undefined ? { difficultyTier: { lte: maxTier } } : {}),
        },
        orderBy: [{ difficultyTier: 'asc' }, { createdAt: 'asc' }],
        select: {
          id: true,
          title: true,
          difficultyTier: true,
          xpValue: true,
          isDaily: true,
        },
      }),
      this.prisma.puzzleAttempt.findMany({
        where: { userId, isCorrect: true },
        select: { puzzleId: true },
        distinct: ['puzzleId'],
      }),
    ]);

    const solvedSet = new Set(solvedAttempts.map((a) => a.puzzleId));
    return puzzles.map((p) => ({
      ...p,
      epValue: p.xpValue,
      solved: solvedSet.has(p.id),
    }));
  }

  async getDailyPuzzle(userId: string) {
    const puzzle = await this.prisma.puzzle.findFirst({
      where: { isActive: true, isDaily: true },
      orderBy: { updatedAt: 'desc' },
      select: {
        id: true,
        title: true,
        difficultyTier: true,
        boardPosition: true,
        hintText: true,
        xpValue: true,
      },
    });
    if (!puzzle) return null;

    const solved = await this.prisma.puzzleAttempt.findFirst({
      where: { userId, puzzleId: puzzle.id, isCorrect: true },
      select: { id: true },
    });

    return {
      ...puzzle,
      epValue: puzzle.xpValue,
      solved: Boolean(solved),
    };
  }

  async getPuzzle(puzzleId: string) {
    const puzzle = await this.prisma.puzzle.findFirst({
      where: { id: puzzleId, isActive: true },
      select: {
        id: true,
        title: true,
        difficultyTier: true,
        boardPosition: true,
        hintText: true,
        xpValue: true,
      },
    });
    if (!puzzle) {
      throw new NotFoundException('Puzzle not found.');
    }
    return { ...puzzle, epValue: puzzle.xpValue };
  }

  async attemptPuzzle(userId: string, puzzleId: string, rawMoves: unknown) {
    if (
      !Array.isArray(rawMoves) ||
      rawMoves.length === 0 ||
      !rawMoves.every((m) => typeof m === 'string' && m.trim().length > 0)
    ) {
      throw new BadRequestException('moves must be a non-empty array of strings.');
    }

    const moves = rawMoves.map((m) => (m as string).trim());
    const puzzle = await this.prisma.puzzle.findFirst({
      where: { id: puzzleId, isActive: true },
    });
    if (!puzzle) {
      throw new NotFoundException('Puzzle not found.');
    }

    const expected = Array.isArray(puzzle.solution)
      ? puzzle.solution.map((m) => String(m).trim())
      : [];
    const isCorrect = validatePuzzleMoves(puzzle.boardPosition, expected, moves);

    if (!isCorrect) {
      await this.prisma.puzzleAttempt.create({
        data: {
          userId,
          puzzleId,
          moves,
          isCorrect: false,
          xpAwarded: 0,
        },
      });
      return {
        correct: false,
        hintText: puzzle.hintText,
        epAwarded: 0,
        xpAwarded: 0,
      };
    }

    return this.prisma.$transaction(async (tx) => {
      if (typeof (tx as { $queryRaw?: unknown }).$queryRaw === 'function') {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      }

      const priorSolve = await tx.puzzleAttempt.findFirst({
        where: { userId, puzzleId, isCorrect: true },
      });

      const epAwarded = priorSolve ? 0 : puzzle.xpValue;

      await tx.puzzleAttempt.create({
        data: {
          userId,
          puzzleId,
          moves,
          isCorrect: true,
          xpAwarded: epAwarded,
        },
      });

      if (epAwarded > 0) {
        const progress = await this.progression.awardPoints(
          tx,
          userId,
          epAwarded,
          { countForStreak: false },
        );
        return {
          correct: true,
          alreadySolved: false,
          epAwarded,
          xpAwarded: epAwarded,
          progress,
        };
      }

      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      return {
        correct: true,
        alreadySolved: true,
        epAwarded: 0,
        xpAwarded: 0,
        progress: {
          epLifetime: user.lifetimeGreenPoints,
          epMonthly: user.epMonthly,
          gpBalance: user.greenPointBalance,
          lifetimeGreenPoints: user.lifetimeGreenPoints,
          greenPointBalance: user.greenPointBalance,
          streakCount: user.streakCount,
          autoFreezeApplied: false,
          rank: rankFor(user.lifetimeGreenPoints),
          rankedUp: false,
        },
      };
    });
  }
}
