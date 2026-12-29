import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  AuditAction,
  ConsentType,
  GpTransactionType,
  Role,
  WasteLogStatus,
} from '../generated/prisma/client.js';
import { ProgressionService } from '../lessons/progression.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
  size: number;
  originalname: string;
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_RESUBMISSIONS = 3;
const DEFAULT_GP_PER_LOG = 20;
const DEFAULT_EP_BONUS = 10;
const DEFAULT_MAX_SACHETS = 100;
const UPLOAD_DIR = join(process.cwd(), 'uploads', 'waste-logs');

const REJECT_REASON_LABELS: Record<string, string> = {
  PHOTO_UNCLEAR: 'Photo unclear',
  COUNT_MISMATCH: "Count doesn't match",
  NOT_SACHETS: 'Not sachets',
  OTHER: 'Other',
};

function parseStatus(raw?: string): WasteLogStatus | undefined {
  if (!raw) return undefined;
  const upper = raw.trim().toUpperCase();
  if (
    upper === WasteLogStatus.PENDING ||
    upper === WasteLogStatus.APPROVED ||
    upper === WasteLogStatus.REJECTED
  ) {
    return upper;
  }
  throw new BadRequestException(
    'status must be pending, approved, or rejected.',
  );
}

function detectImageType(buf: Buffer): 'jpg' | 'png' | null {
  if (
    buf.length >= 3 &&
    buf[0] === 0xff &&
    buf[1] === 0xd8 &&
    buf[2] === 0xff
  ) {
    return 'jpg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  return null;
}

/**
 * Strips EXIF/GPS/XMP/comment segments (APP1..APP15, COM) from JPEG buffers
 * and ancillary text/EXIF chunks from PNG buffers without altering pixels.
 */
function stripImageMetadata(buf: Buffer, ext: 'jpg' | 'png'): Buffer {
  if (ext === 'jpg') {
    const out: Buffer[] = [buf.subarray(0, 2)];
    let offset = 2;
    while (offset + 1 < buf.length) {
      if (buf[offset] !== 0xff) {
        throw new BadRequestException('Invalid JPEG image structure.');
      }
      while (offset < buf.length && buf[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= buf.length) break;
      const marker = buf[offset];
      offset += 1;

      if (marker === 0xd9 || marker === 0xda) {
        // EOI or SOS (entropy stream follows until EOI)
        out.push(Buffer.from([0xff, marker]));
        if (marker === 0xda && offset < buf.length) {
          out.push(buf.subarray(offset));
        }
        return Buffer.concat(out);
      }

      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        out.push(Buffer.from([0xff, marker]));
        continue;
      }

      if (offset + 1 >= buf.length) {
        throw new BadRequestException('Truncated JPEG image segment.');
      }
      const segLen = buf.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buf.length) {
        throw new BadRequestException('Invalid JPEG segment length.');
      }

      const isMetadataMarker =
        (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
      if (!isMetadataMarker) {
        out.push(Buffer.from([0xff, marker]));
        out.push(buf.subarray(offset, offset + segLen));
      }
      offset += segLen;
    }
    return Buffer.concat(out);
  }

  // PNG: keep signature + all critical/safe chunks, drop eXIf/tEXt/iTXt/zTXt
  const out: Buffer[] = [buf.subarray(0, 8)];
  let offset = 8;
  const STRIPPED_PNG_CHUNKS = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt']);
  while (offset + 12 <= buf.length) {
    const dataLen = buf.readUInt32BE(offset);
    const totalLen = 12 + dataLen;
    if (dataLen > 0x7fffffff || offset + totalLen > buf.length) {
      throw new BadRequestException('Invalid PNG image chunk.');
    }
    const chunkType = buf.subarray(offset + 4, offset + 8).toString('ascii');
    if (!STRIPPED_PNG_CHUNKS.has(chunkType)) {
      out.push(buf.subarray(offset, offset + totalLen));
    }
    offset += totalLen;
    if (chunkType === 'IEND') break;
  }
  return Buffer.concat(out);
}

@Injectable()
export class WasteLogsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ProgressionService) private readonly progression: ProgressionService,
  ) {}

  private async deleteStoredPhoto(photoRef?: string | null): Promise<void> {
    if (!photoRef || !photoRef.startsWith('/uploads/waste-logs/')) return;
    const safeName = basename(photoRef);
    await unlink(join(UPLOAD_DIR, safeName)).catch(() => {});
  }

  private async savePhoto(file?: UploadedPhoto): Promise<string> {
    if (!file || !file.buffer || file.size === 0) {
      throw new BadRequestException('A photo is required.');
    }
    if (file.size > MAX_PHOTO_BYTES) {
      throw new BadRequestException('Photo must be 5 MB or smaller.');
    }

    const ext = detectImageType(file.buffer);
    if (!ext) {
      throw new BadRequestException(
        'Photo must be a valid JPEG or PNG image.',
      );
    }

    const cleanBuffer = stripImageMetadata(file.buffer, ext);

    await mkdir(UPLOAD_DIR, { recursive: true });
    const filename = `${randomUUID()}.${ext}`;
    await writeFile(join(UPLOAD_DIR, filename), cleanBuffer);
    return `/uploads/waste-logs/${filename}`;
  }

  private async getRewardsConfig(): Promise<{ gpPerLog: number; epBonus: number }> {
    const [gpCfg, epCfg] = await Promise.all([
      this.prisma.appConfig.findUnique({
        where: { key: 'ecoscan_gp_per_log' },
      }),
      this.prisma.appConfig.findUnique({
        where: { key: 'ecoscan_ep_bonus' },
      }),
    ]);
    return {
      gpPerLog:
        typeof gpCfg?.value === 'number' && gpCfg.value >= 0
          ? gpCfg.value
          : DEFAULT_GP_PER_LOG,
      epBonus:
        typeof epCfg?.value === 'number' && epCfg.value >= 0
          ? epCfg.value
          : DEFAULT_EP_BONUS,
    };
  }

  private async getMaxSachetsPerLog(): Promise<number> {
    const cfg = await this.prisma.appConfig.findUnique({
      where: { key: 'ecoscan_max_sachets' },
    });
    return typeof cfg?.value === 'number' && cfg.value > 0
      ? cfg.value
      : DEFAULT_MAX_SACHETS;
  }

  async submit(userId: string, rawBagCount: unknown, photo?: UploadedPhoto) {
    const bagCount = Number(rawBagCount);
    if (!Number.isInteger(bagCount) || bagCount <= 0) {
      throw new UnprocessableEntityException({
        code: 'INVALID_BAG_COUNT',
        message: 'bagCount must be a positive integer.',
      });
    }
    const maxSachets = await this.getMaxSachetsPerLog();
    if (bagCount > maxSachets) {
      throw new UnprocessableEntityException({
        code: 'EXCEEDS_MAX_SACHETS',
        message: `Maximum ${maxSachets} sachets per submission.`,
      });
    }

    const [user, consent] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId } }),
      this.prisma.consentRecord.findFirst({
        where: {
          userId,
          consentType: {
            in: [ConsentType.DATA_PROCESSING, ConsentType.MEDIA_CAPTURE],
          },
          revokedAt: null,
        },
      }),
    ]);

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException();
    }
    if (!user.cohortId) {
      throw new BadRequestException({
        code: 'NO_COHORT',
        message: 'Join a school cohort before submitting waste logs.',
      });
    }
    if (!consent) {
      throw new ForbiddenException({
        code: 'CONSENT_REQUIRED',
        message:
          'Accept the privacy notice in onboarding before submitting EcoScan logs.',
      });
    }

    const photoRef = await this.savePhoto(photo);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const entry = await tx.wasteLogEntry.create({
          data: {
            userId,
            cohortId: user.cohortId!,
            bagCount,
            photoRef,
            status: WasteLogStatus.PENDING,
          },
        });

        await tx.auditLog.create({
          data: {
            entityType: 'WasteLogEntry',
            entityId: entry.id,
            action: AuditAction.CREATE,
            actorId: userId,
            newData: { bagCount, status: WasteLogStatus.PENDING },
          },
        });

        return entry;
      });
    } catch (err) {
      await this.deleteStoredPhoto(photoRef);
      throw err;
    }
  }

  async listMine(userId: string, rawStatus?: string) {
    const status = parseStatus(rawStatus);
    return this.prisma.wasteLogEntry.findMany({
      where: { userId, ...(status ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
    });
  }

  async resubmit(
    userId: string,
    entryId: string,
    rawBagCount?: unknown,
    photo?: UploadedPhoto,
  ) {
    const entry = await this.prisma.wasteLogEntry.findUnique({
      where: { id: entryId },
    });
    if (!entry || entry.userId !== userId) {
      throw new NotFoundException('Waste log entry not found.');
    }
    if (entry.status !== WasteLogStatus.REJECTED) {
      throw new ConflictException({
        code: 'NOT_REJECTED',
        message: 'Only rejected entries can be resubmitted.',
      });
    }
    if (entry.resubmissionCount >= MAX_RESUBMISSIONS) {
      throw new BadRequestException({
        code: 'MAX_RESUBMISSIONS_REACHED',
        message: 'This entry has reached the maximum resubmission limit.',
      });
    }

    let bagCount = entry.bagCount;
    if (rawBagCount !== undefined && rawBagCount !== '') {
      const parsed = Number(rawBagCount);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new UnprocessableEntityException({
          code: 'INVALID_BAG_COUNT',
          message: 'bagCount must be a positive integer.',
        });
      }
      const maxSachets = await this.getMaxSachetsPerLog();
      if (parsed > maxSachets) {
        throw new UnprocessableEntityException({
          code: 'EXCEEDS_MAX_SACHETS',
          message: `Maximum ${maxSachets} sachets per submission.`,
        });
      }
      bagCount = parsed;
    }

    const newPhotoRef = photo ? await this.savePhoto(photo) : null;
    const photoRef = newPhotoRef ?? entry.photoRef;

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const res = await tx.wasteLogEntry.updateMany({
          where: { id: entryId, userId, status: WasteLogStatus.REJECTED },
          data: {
            bagCount,
            photoRef,
            status: WasteLogStatus.PENDING,
            reviewNote: null,
            reviewedById: null,
            reviewedAt: null,
            resubmissionCount: { increment: 1 },
          },
        });
        if (res.count === 0) {
          throw new ConflictException({
            code: 'NOT_REJECTED',
            message: 'Only rejected entries can be resubmitted.',
          });
        }

        const refreshed = await tx.wasteLogEntry.findUnique({
          where: { id: entryId },
        });

        await tx.auditLog.create({
          data: {
            entityType: 'WasteLogEntry',
            entityId: entryId,
            action: AuditAction.STATUS_CHANGE,
            actorId: userId,
            previousData: {
              bagCount: entry.bagCount,
              status: entry.status,
            },
            newData: {
              bagCount,
              status: WasteLogStatus.PENDING,
            },
          },
        });

        return refreshed!;
      });

      if (newPhotoRef && entry.photoRef !== newPhotoRef) {
        await this.deleteStoredPhoto(entry.photoRef);
      }
      return updated;
    } catch (err) {
      if (newPhotoRef) {
        await this.deleteStoredPhoto(newPhotoRef);
      }
      throw err;
    }
  }

  async listQueue(
    facilitatorId: string,
    role: string,
    rawStatus?: string,
    cohortId?: string,
  ) {
    const status = parseStatus(rawStatus) ?? WasteLogStatus.PENDING;

    if (role === Role.PROGRAM_ADMIN) {
      return this.prisma.wasteLogEntry.findMany({
        where: { status, ...(cohortId ? { cohortId } : {}) },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              name: true,
              username: true,
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      });
    }

    const assignments = await this.prisma.cohortFacilitator.findMany({
      where: { userId: facilitatorId },
      select: { cohortId: true },
    });
    const assignedIds = assignments.map((a) => a.cohortId);

    if (cohortId && !assignedIds.includes(cohortId)) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'You are not assigned to this cohort.',
      });
    }

    const targetCohortIds = cohortId ? [cohortId] : assignedIds;
    if (targetCohortIds.length === 0) {
      return [];
    }

    return this.prisma.wasteLogEntry.findMany({
      where: { status, cohortId: { in: targetCohortIds } },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            name: true,
            username: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async review(
    reviewerId: string,
    role: string,
    entryId: string,
    decisionRaw: unknown,
    noteRaw?: unknown,
    reasonCodeRaw?: unknown,
  ) {
    const decision =
      typeof decisionRaw === 'string' ? decisionRaw.trim().toUpperCase() : '';
    if (
      decision !== WasteLogStatus.APPROVED &&
      decision !== WasteLogStatus.REJECTED
    ) {
      throw new BadRequestException(
        'decision must be "approved" or "rejected".',
      );
    }

    const entry = await this.prisma.wasteLogEntry.findUnique({
      where: { id: entryId },
    });
    if (!entry) {
      throw new NotFoundException('Waste log entry not found.');
    }

    if (role !== Role.PROGRAM_ADMIN) {
      const assigned = await this.prisma.cohortFacilitator.findUnique({
        where: {
          cohortId_userId: { cohortId: entry.cohortId, userId: reviewerId },
        },
      });
      if (!assigned) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: 'You are not assigned to this cohort.',
        });
      }
    }

    if (entry.status !== WasteLogStatus.PENDING) {
      throw new ConflictException({
        code: 'WASTE_LOG_ALREADY_REVIEWED',
        message: 'This entry has already been reviewed.',
      });
    }

    let reasonCode: string | null = null;
    if (typeof reasonCodeRaw === 'string' && reasonCodeRaw.trim().length > 0) {
      const normalized = reasonCodeRaw.trim().toUpperCase();
      if (!REJECT_REASON_LABELS[normalized]) {
        throw new BadRequestException(
          'reasonCode must be one of: PHOTO_UNCLEAR, COUNT_MISMATCH, NOT_SACHETS, OTHER.',
        );
      }
      reasonCode = normalized;
    }

    const noteText =
      typeof noteRaw === 'string' && noteRaw.trim().length > 0
        ? noteRaw.trim()
        : null;
    const reasonLabel = reasonCode ? REJECT_REASON_LABELS[reasonCode] : null;
    const reviewNote =
      reasonLabel && noteText
        ? `${reasonLabel}: ${noteText}`
        : (reasonLabel ?? noteText);
    const { gpPerLog, epBonus } = await this.getRewardsConfig();

    return this.prisma.$transaction(async (tx) => {
      const claim = await tx.wasteLogEntry.updateMany({
        where: { id: entryId, status: WasteLogStatus.PENDING },
        data: {
          status: decision,
          reviewNote,
          reviewedById: reviewerId,
          reviewedAt: new Date(),
          ...(decision === WasteLogStatus.APPROVED
            ? { gpAwarded: gpPerLog, epAwarded: epBonus }
            : {}),
        },
      });
      if (claim.count === 0) {
        throw new ConflictException({
          code: 'WASTE_LOG_ALREADY_REVIEWED',
          message: 'This entry has already been reviewed.',
        });
      }

      const updated = await tx.wasteLogEntry.findUnique({
        where: { id: entryId },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'WasteLogEntry',
          entityId: entryId,
          action: AuditAction.STATUS_CHANGE,
          actorId: reviewerId,
          previousData: { status: entry.status },
          newData: { status: decision, reasonCode, reviewNote },
        },
      });

      if (decision === WasteLogStatus.APPROVED) {
        await this.progression.awardPoints(tx, entry.userId, epBonus, {
          countForStreak: false,
          gpDelta: gpPerLog,
          gpType: GpTransactionType.ECOSCAN_REWARD,
          gpDescription: `EcoScan approved (${entry.bagCount} bags)`,
          gpReferenceId: entryId,
        });
      }

      return updated!;
    });
  }

  async getCohortTotals(userId: string, role: string, cohortId: string) {
    if (role === Role.STUDENT) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { cohortId: true },
      });
      if (user?.cohortId !== cohortId) {
        throw new ForbiddenException();
      }
    } else if (role === Role.FACILITATOR) {
      const assigned = await this.prisma.cohortFacilitator.findUnique({
        where: { cohortId_userId: { cohortId, userId } },
      });
      if (!assigned) {
        throw new ForbiddenException();
      }
    } else if (role !== Role.PROGRAM_ADMIN) {
      throw new ForbiddenException();
    }

    const [agg, rateCfg] = await Promise.all([
      this.prisma.wasteLogEntry.aggregate({
        where: { cohortId, status: WasteLogStatus.APPROVED },
        _sum: { bagCount: true },
        _count: { id: true },
      }),
      this.prisma.appConfig.findUnique({
        where: { key: 'ecoscan_conversion_rate' },
      }),
    ]);

    const rate =
      rateCfg?.value && typeof rateCfg.value === 'object'
        ? (rateCfg.value as { sachetsPerBag?: number; sachetsPerPiece?: number })
        : {};
    const sachetsPerBag =
      typeof rate.sachetsPerBag === 'number' && rate.sachetsPerBag > 0
        ? rate.sachetsPerBag
        : 50;
    const sachetsPerPiece =
      typeof rate.sachetsPerPiece === 'number' && rate.sachetsPerPiece > 0
        ? rate.sachetsPerPiece
        : 500;

    const totalBags = agg._sum.bagCount ?? 0;
    const estimatedSachets = totalBags * sachetsPerBag;
    const estimatedPieces = Math.floor(estimatedSachets / sachetsPerPiece);

    return {
      cohortId,
      approvedEntries: agg._count.id,
      totalBags,
      estimatedSachets,
      estimatedPieces,
    };
  }

  async getAuthorizedPhoto(
    userId: string,
    role: string,
    entryId: string,
  ): Promise<{ buffer: Buffer; mimeType: string }> {
    const entry = await this.prisma.wasteLogEntry.findUnique({
      where: { id: entryId },
      select: {
        id: true,
        userId: true,
        cohortId: true,
        photoRef: true,
      },
    });
    if (!entry || !entry.photoRef || entry.photoRef === 'scrubbed') {
      throw new NotFoundException('Waste log photo not found.');
    }

    if (role === Role.STUDENT) {
      if (entry.userId !== userId) {
        throw new ForbiddenException();
      }
    } else if (role === Role.FACILITATOR) {
      const assigned = await this.prisma.cohortFacilitator.findUnique({
        where: {
          cohortId_userId: { cohortId: entry.cohortId, userId },
        },
      });
      if (!assigned) {
        throw new ForbiddenException();
      }
    } else if (role !== Role.PROGRAM_ADMIN) {
      throw new ForbiddenException();
    }

    if (!entry.photoRef.startsWith('/uploads/waste-logs/')) {
      throw new NotFoundException('Waste log photo not found.');
    }

    const safeName = basename(entry.photoRef);
    let buffer: Buffer;
    try {
      buffer = await readFile(join(UPLOAD_DIR, safeName));
    } catch {
      throw new NotFoundException('Waste log photo file missing.');
    }

    const ext = detectImageType(buffer);
    const mimeType = ext === 'png' ? 'image/png' : 'image/jpeg';
    return { buffer, mimeType };
  }
}
