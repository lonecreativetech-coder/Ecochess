import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashOtp } from './hash.js';

export type OtpPurpose = 'LOGIN' | 'DELETE_ACCOUNT';

const OTP_TTL_SECONDS = 300;
const MAX_REQUESTS_PER_PHONE = 3;
const PHONE_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_IP = 10;
const MAX_VERIFY_PER_IP = 20;
const IP_WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export function parseOtpPurpose(raw?: unknown): OtpPurpose {
  if (raw === undefined || raw === null || raw === '') {
    return 'LOGIN';
  }
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (upper === 'LOGIN' || upper === 'DELETE_ACCOUNT') {
      return upper;
    }
  }
  throw new BadRequestException('Invalid OTP purpose.');
}

@Injectable()
export class OtpService {
  private readonly logger = new Logger(OtpService.name);
  private readonly ipRequestHits = new Map<string, number[]>();
  private readonly ipVerifyHits = new Map<string, number[]>();

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private checkIpRateLimit(
    bucket: Map<string, number[]>,
    maxHits: number,
    ip?: string,
  ): void {
    const now = Date.now();
    const cutoff = now - IP_WINDOW_MS;

    // Prune expired buckets to prevent unbounded memory growth
    for (const [key, timestamps] of bucket.entries()) {
      const fresh = timestamps.filter((ts) => ts >= cutoff);
      if (fresh.length === 0) {
        bucket.delete(key);
      } else if (fresh.length !== timestamps.length) {
        bucket.set(key, fresh);
      }
    }

    if (!ip) return;
    const recent = bucket.get(ip) ?? [];
    if (recent.length >= maxHits) {
      throw new HttpException(
        {
          code: 'TOO_MANY_REQUESTS',
          message: 'Too many requests from this IP. Please wait and try again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    recent.push(now);
    bucket.set(ip, recent);
  }

  async requestCode(
    phone: string,
    ip?: string,
    purpose: OtpPurpose = 'LOGIN',
  ): Promise<{ expiresInSeconds: number }> {
    this.checkIpRateLimit(this.ipRequestHits, MAX_REQUESTS_PER_IP, ip);

    const since = new Date(Date.now() - PHONE_WINDOW_MS);
    const recent = await this.prisma.otpCode.count({
      where: { identifier: phone, purpose, createdAt: { gte: since } },
    });
    if (recent >= MAX_REQUESTS_PER_PHONE) {
      throw new HttpException(
        {
          code: 'TOO_MANY_REQUESTS',
          message: 'Too many code requests. Please wait and try again.',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (
      process.env.NODE_ENV === 'production' ||
      process.env.OTP_DELIVERY !== 'console'
    ) {
      throw new HttpException(
        {
          code: 'SERVICE_UNAVAILABLE',
          message: 'OTP delivery is not configured.',
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    await this.prisma.$transaction([
      this.prisma.otpCode.updateMany({
        where: { identifier: phone, purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.prisma.otpCode.create({
        data: {
          identifier: phone,
          purpose,
          codeHash: hashOtp(phone, code),
          expiresAt: new Date(Date.now() + OTP_TTL_SECONDS * 1000),
        },
      }),
    ]);

    this.logger.warn(`DEV ONLY - OTP (${purpose}) for ${phone}: ${code}`);
    return { expiresInSeconds: OTP_TTL_SECONDS };
  }

  async verifyCode(
    phone: string,
    code: string,
    ip?: string,
    purpose: OtpPurpose = 'LOGIN',
  ): Promise<void> {
    this.checkIpRateLimit(this.ipVerifyHits, MAX_VERIFY_PER_IP, ip);

    const invalid = (): UnauthorizedException =>
      new UnauthorizedException('Invalid or expired code.');

    const record = await this.prisma.otpCode.findFirst({
      where: { identifier: phone, purpose, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!record || record.expiresAt.getTime() < Date.now()) {
      throw invalid();
    }

    const claimed = await this.prisma.otpCode.updateMany({
      where: {
        id: record.id,
        consumedAt: null,
        attempts: { lt: MAX_ATTEMPTS },
      },
      data: { attempts: { increment: 1 } },
    });
    if (claimed.count === 0) {
      throw invalid();
    }

    const expected = Buffer.from(record.codeHash, 'hex');
    const actual = Buffer.from(hashOtp(phone, code), 'hex');
    const matches =
      expected.length === actual.length && timingSafeEqual(expected, actual);

    if (!matches) {
      if (record.attempts + 1 >= MAX_ATTEMPTS) {
        await this.prisma.otpCode.updateMany({
          where: { id: record.id, consumedAt: null },
          data: { consumedAt: new Date() },
        });
      }
      throw invalid();
    }

    const consumed = await this.prisma.otpCode.updateMany({
      where: { id: record.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count === 0) {
      throw invalid();
    }
  }
}
