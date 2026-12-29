import {
  BadRequestException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { OtpService } from './otp.service.js';
import { TokensService, TokenPair } from './tokens.service.js';
import { validateUsernameFormat } from './username.js';

const GRACE_PERIOD_MS = 30 * 24 * 60 * 60 * 1000;

export interface JoinCohortResult {
  cohortId: string;
  cohortName: string;
  schoolId: string;
  schoolName: string;
}

@Injectable()
export class AuthService {
  constructor(
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TokensService) private readonly tokens: TokensService,
  ) {}

  async verifyOtp(
    phone: string,
    code: string,
    ip?: string,
  ): Promise<TokenPair & { isNewUser: boolean; role: string }> {
    await this.otp.verifyCode(phone, code, ip, 'LOGIN');

    const existing = await this.prisma.user.findUnique({ where: { phone } });
    let user = existing;

    if (!user) {
      user = await this.prisma.user.create({ data: { phone } });
    } else if (user.deletedAt !== null) {
      const elapsed = Date.now() - user.deletedAt.getTime();
      if (elapsed <= GRACE_PERIOD_MS) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: { deletedAt: null },
        });
      } else {
        throw new GoneException({
          code: 'ACCOUNT_DELETED',
          message: 'This account has been permanently deleted.',
        });
      }
    }

    const pair = await this.tokens.issueTokens(user);
    return { ...pair, isNewUser: existing === null, role: user.role };
  }

  async checkUsernameAvailability(
    rawUsername: unknown,
    excludeUserId?: string,
  ): Promise<{ available: boolean; normalized?: string; reason?: string }> {
    const check = validateUsernameFormat(rawUsername);
    if (!check.valid || !check.normalized) {
      return { available: false, reason: check.reason };
    }

    const existing = await this.prisma.user.findFirst({
      where: {
        username: { equals: check.normalized, mode: 'insensitive' },
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      },
      select: { id: true },
    });

    if (existing) {
      return {
        available: false,
        normalized: check.normalized,
        reason: 'That username is already taken.',
      };
    }

    return { available: true, normalized: check.normalized };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    return this.tokens.refresh(refreshToken);
  }

  async logout(refreshToken: string): Promise<void> {
    await this.tokens.revokeToken(refreshToken);
  }

  async logoutAll(userId: string): Promise<void> {
    await this.tokens.revokeAllForUser(userId);
  }

  async joinCohort(userId: string, rawCode: string): Promise<JoinCohortResult> {
    const normalized = rawCode.trim().toUpperCase();

    return this.prisma.$transaction(async (tx) => {
      const joinCode = await tx.joinCode.findUnique({
        where: { code: normalized },
        include: { cohort: { include: { school: true } } },
      });

      if (!joinCode || !joinCode.isActive || !joinCode.cohort.isActive) {
        throw new NotFoundException({
          code: 'INVALID_JOIN_CODE',
          message: 'Join code not found or inactive.',
        });
      }

      if (joinCode.expiresAt.getTime() < Date.now()) {
        throw new GoneException({
          code: 'JOIN_CODE_EXPIRED',
          message: 'This join code has expired.',
        });
      }

      if (
        joinCode.maxUses !== null &&
        joinCode.currentUses >= joinCode.maxUses
      ) {
        throw new BadRequestException({
          code: 'JOIN_CODE_EXHAUSTED',
          message: 'This join code has reached its maximum uses.',
        });
      }

      const claimed = await tx.joinCode.updateMany({
        where: {
          id: joinCode.id,
          isActive: true,
          ...(joinCode.maxUses !== null
            ? { currentUses: { lt: joinCode.maxUses } }
            : {}),
        },
        data: {
          currentUses: { increment: 1 },
          ...(joinCode.type === 'SINGLE_USE' ||
          (joinCode.maxUses !== null &&
            joinCode.currentUses + 1 >= joinCode.maxUses)
            ? { isActive: false }
            : {}),
        },
      });
      if (claimed.count === 0) {
        throw new BadRequestException({
          code: 'JOIN_CODE_EXHAUSTED',
          message: 'This join code has reached its maximum uses.',
        });
      }

      await tx.user.update({
        where: { id: userId },
        data: { cohortId: joinCode.cohortId },
      });

      return {
        cohortId: joinCode.cohort.id,
        cohortName: joinCode.cohort.name,
        schoolId: joinCode.cohort.school.id,
        schoolName: joinCode.cohort.school.name,
      };
    });
  }

  async selectCohort(
    userId: string,
    cohortId: string,
  ): Promise<JoinCohortResult> {
    const cohort = await this.prisma.cohort.findFirst({
      where: { id: cohortId, isActive: true, school: { isActive: true } },
      include: { school: true },
    });
    if (!cohort) {
      throw new NotFoundException('Cohort not found.');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { cohortId: cohort.id },
    });

    return {
      cohortId: cohort.id,
      cohortName: cohort.name,
      schoolId: cohort.school.id,
      schoolName: cohort.school.name,
    };
  }
}
