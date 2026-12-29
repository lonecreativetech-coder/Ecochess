import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service.js';
import { OtpService } from '../auth/otp.service.js';
import { normalizePhone } from '../auth/phone.js';
import { TokensService } from '../auth/tokens.service.js';
import { watMonthKey } from '../common/time.js';
import {
  ConsentCaptureMethod,
  ConsentType,
  NotificationType,
  StreakFreezeStatus,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { rankFor, type RankInfo } from './ladder.js';

const VALID_AGE_BANDS = new Set([
  '9_11',
  '12_14',
  '15_17',
  '18_PLUS',
  'UNDER_10',
  '10_13',
  '14_17',
]);
const USERNAME_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
const CURRENT_NOTICE_VERSION = '1.0';

const ALL_NOTIFICATION_TYPES: NotificationType[] = [
  NotificationType.STREAK_REMINDER,
  NotificationType.RANK_UP,
  NotificationType.EVENT_ALERT,
  NotificationType.WASTE_LOG_STATUS,
  NotificationType.BADGE_EARNED,
];

export type FunLevel = 'playful' | 'calm';

export function defaultFunLevelForAgeBand(ageBand?: string | null): FunLevel {
  if (
    ageBand === '15_17' ||
    ageBand === '18_PLUS' ||
    ageBand === '15-17' ||
    ageBand === '18+'
  ) {
    return 'calm';
  }
  return 'playful';
}

export interface UserProfileResponse {
  id: string;
  firstName: string | null;
  lastName: string | null;
  name: string | null;
  username: string | null;
  phone: string;
  ageBand: string | null;
  avatarId: string;
  chessLevel: string | null;
  firstGoal: string | null;
  reminderTime: string | null;
  autoProtectStreak: boolean;
  hapticsEnabled: boolean;
  reduceMotion: boolean | null;
  soundEnabled: boolean;
  funLevel: FunLevel;
  role: string;
  cohortId: string | null;
  epLifetime: number;
  epMonthly: number;
  gpBalance: number;
  lifetimeGreenPoints: number;
  greenPointBalance: number;
  streakCount: number;
  freezesHeld: number;
  lastAutoFreezeDate: Date | null;
  rank: RankInfo;
}

@Injectable()
export class UsersService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(OtpService) private readonly otp: OtpService,
    @Inject(TokensService) private readonly tokens: TokensService,
    @Inject(AuthService) private readonly auth: AuthService,
  ) {}

  async getProfile(userId: string): Promise<UserProfileResponse> {
    const [user, freezesHeld] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.streakFreeze.count({
        where: {
          userId,
          status: StreakFreezeStatus.AVAILABLE,
          expiresAt: { gt: new Date() },
        },
      }),
    ]);

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException();
    }

    const currentMonthKey = watMonthKey(new Date());
    const epMonthly =
      user.epMonthKey === currentMonthKey ? user.epMonthly : 0;

    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      name: user.name ?? user.firstName,
      username: user.username,
      phone: user.phone,
      ageBand: user.ageBand,
      avatarId: user.avatarId,
      chessLevel: user.chessLevel,
      firstGoal: user.firstGoal,
      reminderTime: user.reminderTime,
      autoProtectStreak: user.autoProtectStreak,
      hapticsEnabled: user.hapticsEnabled,
      reduceMotion: user.reduceMotion,
      soundEnabled: user.soundEnabled,
      funLevel:
        user.funLevel === 'calm' || user.funLevel === 'playful'
          ? user.funLevel
          : defaultFunLevelForAgeBand(user.ageBand),
      role: user.role,
      cohortId: user.cohortId,
      epLifetime: user.lifetimeGreenPoints,
      epMonthly,
      gpBalance: user.greenPointBalance,
      lifetimeGreenPoints: user.lifetimeGreenPoints,
      greenPointBalance: user.greenPointBalance,
      streakCount: user.streakCount,
      freezesHeld,
      lastAutoFreezeDate: user.lastAutoFreezeDate,
      rank: rankFor(user.lifetimeGreenPoints),
    };
  }

  async updateProfile(
    userId: string,
    input: Record<string, unknown>,
  ): Promise<UserProfileResponse> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt !== null) {
      throw new NotFoundException();
    }

    const data: Record<string, unknown> = {};

    if (input.firstName !== undefined) {
      if (typeof input.firstName !== 'string' || !input.firstName.trim()) {
        throw new BadRequestException('firstName must be a non-empty string.');
      }
      data.firstName = input.firstName.trim().slice(0, 50);
    }

    if (input.lastName !== undefined) {
      if (typeof input.lastName !== 'string' || !input.lastName.trim()) {
        throw new BadRequestException('lastName must be a non-empty string.');
      }
      data.lastName = input.lastName.trim().slice(0, 50);
    }

    if (data.firstName !== undefined || data.lastName !== undefined) {
      const fn = (data.firstName as string | undefined) ?? user.firstName ?? '';
      const ln = (data.lastName as string | undefined) ?? user.lastName ?? '';
      data.name = `${fn} ${ln}`.trim();
    } else if (input.name !== undefined) {
      if (typeof input.name !== 'string' || !input.name.trim()) {
        throw new BadRequestException('name must be a non-empty string.');
      }
      data.name = input.name.trim().slice(0, 100);
    }

    if (input.username !== undefined) {
      if (
        user.username &&
        user.usernameUpdatedAt &&
        Date.now() - user.usernameUpdatedAt.getTime() < USERNAME_COOLDOWN_MS
      ) {
        throw new BadRequestException({
          code: 'USERNAME_COOLDOWN',
          message: 'You can change your username once every 30 days.',
        });
      }
      const check = await this.auth.checkUsernameAvailability(
        input.username,
        userId,
      );
      if (!check.available || !check.normalized) {
        throw new ConflictException({
          code: 'USERNAME_UNAVAILABLE',
          message: check.reason ?? 'Username is not available.',
        });
      }
      data.username = check.normalized;
      data.usernameUpdatedAt = new Date();
    }

    if (input.ageBand !== undefined) {
      if (
        typeof input.ageBand !== 'string' ||
        !VALID_AGE_BANDS.has(input.ageBand)
      ) {
        throw new BadRequestException(
          'ageBand must be one of: 9_11, 12_14, 15_17, 18_PLUS.',
        );
      }
      data.ageBand = input.ageBand;
    }

    if (typeof input.avatarId === 'string' && input.avatarId.trim()) {
      data.avatarId = input.avatarId.trim().slice(0, 50);
    }
    if (typeof input.chessLevel === 'string') {
      data.chessLevel = input.chessLevel.trim().slice(0, 40);
    }
    if (typeof input.firstGoal === 'string') {
      data.firstGoal = input.firstGoal.trim().slice(0, 40);
    }
    if (input.reminderTime !== undefined) {
      data.reminderTime =
        typeof input.reminderTime === 'string'
          ? input.reminderTime.trim().slice(0, 20)
          : null;
    }
    if (typeof input.autoProtectStreak === 'boolean') {
      data.autoProtectStreak = input.autoProtectStreak;
    }
    if (typeof input.hapticsEnabled === 'boolean') {
      data.hapticsEnabled = input.hapticsEnabled;
    }
    if (typeof input.reduceMotion === 'boolean' || input.reduceMotion === null) {
      data.reduceMotion = input.reduceMotion;
    }
    if (typeof input.soundEnabled === 'boolean') {
      data.soundEnabled = input.soundEnabled;
    }
    const rawFunLevel = input.funLevel ?? input.fun_level;
    if (rawFunLevel !== undefined) {
      if (rawFunLevel !== 'playful' && rawFunLevel !== 'calm') {
        throw new BadRequestException(
          'fun_level must be "playful" or "calm".',
        );
      }
      data.funLevel = rawFunLevel;
    }

    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Provide at least one field to update.');
    }

    await this.prisma.user.update({ where: { id: userId }, data });
    return this.getProfile(userId);
  }

  private async getCurrentNoticeVersion(): Promise<string> {
    const cfg = await this.prisma.appConfig.findUnique({
      where: { key: 'privacy_notice_version' },
    });
    return typeof cfg?.value === 'string' ? cfg.value : CURRENT_NOTICE_VERSION;
  }

  async grantConsent(
    userId: string,
    input: {
      consentType?: unknown;
      noticeVersion?: unknown;
      ageBand?: unknown;
      guardianName?: unknown;
      guardianPhone?: unknown;
      captureMethod?: unknown;
    },
  ) {
    const consentType =
      input.consentType === ConsentType.MEDIA_CAPTURE
        ? ConsentType.MEDIA_CAPTURE
        : ConsentType.DATA_PROCESSING;

    const currentVersion = await this.getCurrentNoticeVersion();
    const noticeVersion =
      typeof input.noticeVersion === 'string' && input.noticeVersion.trim()
        ? input.noticeVersion.trim()
        : currentVersion;

    const guardianName =
      typeof input.guardianName === 'string' && input.guardianName.trim()
        ? input.guardianName.trim()
        : null;

    let guardianPhone: string | null = null;
    if (input.guardianPhone !== undefined && input.guardianPhone !== null) {
      guardianPhone = normalizePhone(input.guardianPhone);
      if (!guardianPhone) {
        throw new BadRequestException('Enter a valid guardianPhone.');
      }
    }

    const captureMethod =
      input.captureMethod === ConsentCaptureMethod.SIGNED_FORM_UPLOAD
        ? ConsentCaptureMethod.SIGNED_FORM_UPLOAD
        : ConsentCaptureMethod.IN_APP_CHECKBOX;

    return this.prisma.consentRecord.create({
      data: {
        userId,
        consentType,
        noticeVersion,
        ageBand:
          typeof input.ageBand === 'string' ? input.ageBand.trim() : null,
        guardianName,
        guardianPhone,
        captureMethod,
      },
    });
  }

  async getConsentStatus(userId: string) {
    const [active, currentNoticeVersion] = await Promise.all([
      this.prisma.consentRecord.findMany({
        where: { userId, revokedAt: null },
        orderBy: { grantedAt: 'desc' },
      }),
      this.getCurrentNoticeVersion(),
    ]);

    const dataProcessing = active.find(
      (c) => c.consentType === ConsentType.DATA_PROCESSING,
    );
    const mediaCapture = active.find(
      (c) => c.consentType === ConsentType.MEDIA_CAPTURE,
    );

    const acceptedVersion = dataProcessing?.noticeVersion ?? null;
    const needsReconsent =
      !dataProcessing || acceptedVersion !== currentNoticeVersion;

    return {
      accepted: Boolean(dataProcessing),
      noticeVersion: acceptedVersion,
      currentNoticeVersion,
      needsReconsent,
      acceptedAt: dataProcessing?.grantedAt ?? null,
      DATA_PROCESSING: dataProcessing
        ? {
            granted: true,
            noticeVersion: dataProcessing.noticeVersion,
            grantedAt: dataProcessing.grantedAt,
          }
        : { granted: false },
      MEDIA_CAPTURE: mediaCapture
        ? {
            granted: true,
            grantedAt: mediaCapture.grantedAt,
            guardianName: mediaCapture.guardianName,
          }
        : { granted: false },
    };
  }

  async revokeConsent(userId: string, rawType: string) {
    if (
      rawType !== ConsentType.MEDIA_CAPTURE &&
      rawType !== ConsentType.DATA_PROCESSING
    ) {
      throw new BadRequestException(
        'type must be MEDIA_CAPTURE or DATA_PROCESSING.',
      );
    }

    const updated = await this.prisma.consentRecord.updateMany({
      where: { userId, consentType: rawType, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    return { revoked: updated.count > 0 };
  }

  async getGpHistory(userId: string) {
    return this.prisma.gpTransaction.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async getNotificationPreferences(userId: string) {
    const rows = await this.prisma.notificationPreference.findMany({
      where: { userId },
    });
    const map = new Map(rows.map((r) => [r.type, r.enabled]));
    return ALL_NOTIFICATION_TYPES.map((type) => ({
      type,
      enabled: map.get(type) ?? true,
    }));
  }

  async updateNotificationPreferences(userId: string, items: unknown) {
    if (!Array.isArray(items) || items.length === 0) {
      throw new BadRequestException(
        'Provide an array of { type, enabled } preferences.',
      );
    }

    const validTypes = new Set<string>(ALL_NOTIFICATION_TYPES);
    const updates: Array<{ type: NotificationType; enabled: boolean }> = [];

    for (const item of items) {
      if (
        typeof item !== 'object' ||
        item === null ||
        typeof (item as Record<string, unknown>).type !== 'string' ||
        !validTypes.has((item as Record<string, unknown>).type as string) ||
        typeof (item as Record<string, unknown>).enabled !== 'boolean'
      ) {
        throw new BadRequestException('Invalid notification preference entry.');
      }
      updates.push({
        type: (item as Record<string, unknown>).type as NotificationType,
        enabled: (item as Record<string, unknown>).enabled as boolean,
      });
    }

    await this.prisma.$transaction(
      updates.map((u) =>
        this.prisma.notificationPreference.upsert({
          where: { userId_type: { userId, type: u.type } },
          create: { userId, type: u.type, enabled: u.enabled },
          update: { enabled: u.enabled },
        }),
      ),
    );

    return this.getNotificationPreferences(userId);
  }

  async requestAccountDeletion(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.deletedAt !== null) {
      throw new NotFoundException();
    }

    await this.otp.verifyCode(user.phone, code, undefined, 'DELETE_ACCOUNT');

    const deletedAt = new Date();
    await this.prisma.user.update({
      where: { id: userId },
      data: { deletedAt },
    });
    await this.tokens.revokeAllForUser(userId);

    return {
      deletedAt,
      gracePeriodDays: 30,
    };
  }
}
