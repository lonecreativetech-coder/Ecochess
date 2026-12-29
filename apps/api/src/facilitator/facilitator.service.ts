import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomInt } from 'node:crypto';
import {
  AuditAction,
  EventRegistrationStatus,
  GpTransactionType,
  JoinCodeType,
  Role,
  WasteLogStatus,
} from '../generated/prisma/client.js';
import { ProgressionService } from '../lessons/progression.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

const DEFAULT_EXPIRES_DAYS = 30;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateJoinCodeString(): string {
  let prefix = '';
  for (let i = 0; i < 4; i++) {
    prefix += LETTERS[randomInt(0, LETTERS.length)];
  }
  const digits = randomInt(0, 10000).toString().padStart(4, '0');
  return `${prefix}-${digits}`;
}

@Injectable()
export class FacilitatorService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(ProgressionService) private readonly progression: ProgressionService,
  ) {}

  private async assertCohortAccess(
    userId: string,
    role: string,
    cohortId: string,
  ): Promise<void> {
    if (role === Role.PROGRAM_ADMIN) return;
    const assigned = await this.prisma.cohortFacilitator.findUnique({
      where: { cohortId_userId: { cohortId, userId } },
    });
    if (!assigned) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'You are not assigned to this cohort.',
      });
    }
  }

  async getDashboard(userId: string, role: string) {
    const cohorts =
      role === Role.PROGRAM_ADMIN
        ? await this.prisma.cohort.findMany({
            where: { isActive: true },
            include: { school: { select: { id: true, name: true } } },
          })
        : (
            await this.prisma.cohortFacilitator.findMany({
              where: { userId },
              include: {
                cohort: {
                  include: { school: { select: { id: true, name: true } } },
                },
              },
            })
          ).map((a) => a.cohort);

    const cohortIds = cohorts.map((c) => c.id);
    const [studentCount, pendingWasteLogs, upcomingEvents] = await Promise.all([
      cohortIds.length
        ? this.prisma.user.count({
            where: {
              cohortId: { in: cohortIds },
              role: Role.STUDENT,
              deletedAt: null,
            },
          })
        : 0,
      cohortIds.length
        ? this.prisma.wasteLogEntry.count({
            where: {
              cohortId: { in: cohortIds },
              status: WasteLogStatus.PENDING,
            },
          })
        : 0,
      this.prisma.event.findMany({
        where: { isActive: true, date: { gte: new Date() } },
        orderBy: { date: 'asc' },
        take: 5,
        select: {
          id: true,
          title: true,
          type: true,
          date: true,
          venue: true,
          currentRegistrations: true,
        },
      }),
    ]);

    return {
      cohorts,
      studentCount,
      pendingWasteLogs,
      upcomingEvents,
    };
  }

  async getCohortRoster(userId: string, role: string, cohortId: string) {
    await this.assertCohortAccess(userId, role, cohortId);
    return this.prisma.user.findMany({
      where: { cohortId, role: Role.STUDENT, deletedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        username: true,
        avatarId: true,
        ageBand: true,
        lifetimeGreenPoints: true,
        streakCount: true,
        streakLastDate: true,
      },
      orderBy: [{ firstName: 'asc' }, { username: 'asc' }],
    });
  }

  private async assertEventAccess(
    userId: string,
    role: string,
    eventId: string,
  ): Promise<string[] | null> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      include: { targets: true },
    });
    if (!event) {
      throw new NotFoundException('Event not found.');
    }

    if (role === Role.PROGRAM_ADMIN) {
      return null;
    }

    const assignments = await this.prisma.cohortFacilitator.findMany({
      where: { userId },
      include: { cohort: { select: { id: true, schoolId: true } } },
    });
    const assignedCohortIds = assignments.map((a) => a.cohort.id);
    const assignedSchoolIds = new Set(assignments.map((a) => a.cohort.schoolId));

    const hasTargetMatch =
      assignedCohortIds.length > 0 &&
      (event.targetAll ||
        event.targets.some(
          (t) =>
            (t.cohortId !== null && assignedCohortIds.includes(t.cohortId)) ||
            (t.schoolId !== null && assignedSchoolIds.has(t.schoolId)),
        ));

    if (!hasTargetMatch) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: 'You are not authorized to access attendees for this event.',
      });
    }

    return assignedCohortIds;
  }

  async getEventAttendees(userId: string, role: string, eventId: string) {
    const assignedCohortIds = await this.assertEventAccess(
      userId,
      role,
      eventId,
    );

    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, title: true, date: true, venue: true },
    });
    if (!event) {
      throw new NotFoundException('Event not found.');
    }

    const registrations = await this.prisma.eventRegistration.findMany({
      where: {
        eventId,
        status: {
          in: [
            EventRegistrationStatus.REGISTERED,
            EventRegistrationStatus.ATTENDED,
          ],
        },
        ...(assignedCohortIds !== null
          ? { user: { cohortId: { in: assignedCohortIds } } }
          : {}),
      },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            username: true,
            avatarId: true,
            cohortId: true,
          },
        },
      },
      orderBy: { registeredAt: 'asc' },
    });

    return { event, attendees: registrations };
  }

  async markEventAttendance(
    userId: string,
    role: string,
    eventId: string,
    rawRecords: unknown,
  ) {
    if (!Array.isArray(rawRecords) || rawRecords.length === 0) {
      throw new BadRequestException(
        'records must be a non-empty array of { userId, status }.',
      );
    }

    const assignedCohortIds = await this.assertEventAccess(
      userId,
      role,
      eventId,
    );

    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
    });
    if (!event) {
      throw new NotFoundException('Event not found.');
    }

    let updatedCount = 0;

    await this.prisma.$transaction(async (tx) => {
      for (const item of rawRecords) {
        if (typeof item !== 'object' || item === null) continue;
        const rec = item as { userId?: unknown; status?: unknown };
        if (typeof rec.userId !== 'string') continue;

        if (
          rec.status !== EventRegistrationStatus.REGISTERED &&
          rec.status !== EventRegistrationStatus.ATTENDED
        ) {
          throw new BadRequestException(
            'status must be REGISTERED or ATTENDED.',
          );
        }
        const targetStatus = rec.status;

        const existing = await tx.eventRegistration.findUnique({
          where: { userId_eventId: { userId: rec.userId, eventId } },
          include: { user: { select: { cohortId: true } } },
        });
        if (!existing) continue;
        if (
          assignedCohortIds !== null &&
          (!existing.user.cohortId ||
            !assignedCohortIds.includes(existing.user.cohortId))
        ) {
          throw new ForbiddenException({
            code: 'FORBIDDEN',
            message: 'You cannot mark attendance for students outside your cohorts.',
          });
        }

        if (existing.status !== targetStatus) {
          await tx.eventRegistration.update({
            where: { id: existing.id },
            data: { status: targetStatus },
          });
          updatedCount += 1;

          if (
            targetStatus === EventRegistrationStatus.ATTENDED &&
            (event.epReward > 0 || event.gpReward > 0)
          ) {
            const alreadyRewarded = await tx.gpTransaction.findFirst({
              where: {
                userId: rec.userId,
                type: GpTransactionType.EVENT_REWARD,
                referenceId: event.id,
              },
            });
            if (!alreadyRewarded) {
              await this.progression.awardPoints(
                tx,
                rec.userId,
                event.epReward,
                {
                  countForStreak: false,
                  gpDelta: event.gpReward,
                  gpType: GpTransactionType.EVENT_REWARD,
                  gpDescription: `Attended: ${event.title}`,
                  gpReferenceId: event.id,
                },
              );
            }
          }
        }
      }
    });

    return { eventId, updatedCount };
  }

  async previewLessons() {
    return this.prisma.lesson.findMany({
      where: { isActive: true },
      orderBy: [{ track: 'asc' }, { order: 'asc' }],
    });
  }

  async previewPuzzles() {
    return this.prisma.puzzle.findMany({
      where: { isActive: true },
      orderBy: [{ difficultyTier: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async createJoinCode(
    userId: string,
    role: string,
    input: {
      cohortId?: unknown;
      type?: unknown;
      maxUses?: unknown;
      expiresInDays?: unknown;
    },
  ) {
    const cohortId =
      typeof input.cohortId === 'string' ? input.cohortId.trim() : '';
    if (!cohortId) {
      throw new BadRequestException('cohortId is required.');
    }

    await this.assertCohortAccess(userId, role, cohortId);

    const cohort = await this.prisma.cohort.findUnique({
      where: { id: cohortId },
    });
    if (!cohort || !cohort.isActive) {
      throw new NotFoundException('Cohort not found.');
    }

    const type =
      input.type === JoinCodeType.SINGLE_USE || input.type === 'single_use'
        ? JoinCodeType.SINGLE_USE
        : JoinCodeType.MULTI_USE;

    let maxUses: number | null = type === JoinCodeType.SINGLE_USE ? 1 : null;
    if (
      type === JoinCodeType.MULTI_USE &&
      input.maxUses !== undefined &&
      input.maxUses !== null
    ) {
      const parsed = Number(input.maxUses);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new BadRequestException('maxUses must be a positive integer.');
      }
      maxUses = parsed;
    }

    const days =
      typeof input.expiresInDays === 'number' && input.expiresInDays > 0
        ? input.expiresInDays
        : DEFAULT_EXPIRES_DAYS;
    const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);

    const code = generateJoinCodeString();

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.joinCode.create({
        data: {
          code,
          cohortId,
          createdById: userId,
          type,
          maxUses,
          expiresAt,
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'JoinCode',
          entityId: created.id,
          action: AuditAction.CREATE,
          actorId: userId,
          newData: { code, cohortId, type, maxUses },
        },
      });

      return created;
    });
  }

  async listJoinCodes(userId: string, role: string, cohortId?: string) {
    if (cohortId) {
      await this.assertCohortAccess(userId, role, cohortId);
      return this.prisma.joinCode.findMany({
        where: { cohortId, isActive: true },
        orderBy: { createdAt: 'desc' },
      });
    }

    if (role === Role.PROGRAM_ADMIN) {
      return this.prisma.joinCode.findMany({
        where: { isActive: true },
        orderBy: { createdAt: 'desc' },
      });
    }

    const assigned = await this.prisma.cohortFacilitator.findMany({
      where: { userId },
      select: { cohortId: true },
    });
    const ids = assigned.map((a) => a.cohortId);
    if (ids.length === 0) return [];

    return this.prisma.joinCode.findMany({
      where: { cohortId: { in: ids }, isActive: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeJoinCode(userId: string, role: string, codeId: string) {
    const existing = await this.prisma.joinCode.findUnique({
      where: { id: codeId },
    });
    if (!existing) {
      throw new NotFoundException('Join code not found.');
    }

    await this.assertCohortAccess(userId, role, existing.cohortId);

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.joinCode.update({
        where: { id: codeId },
        data: { isActive: false },
      });

      await tx.auditLog.create({
        data: {
          entityType: 'JoinCode',
          entityId: codeId,
          action: AuditAction.DELETE,
          actorId: userId,
          previousData: { isActive: existing.isActive },
          newData: { isActive: false },
        },
      });

      return updated;
    });
  }

  async getCohortProgress(userId: string, role: string, cohortId: string) {
    await this.assertCohortAccess(userId, role, cohortId);

    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    const [
      students,
      lessonsCompleted,
      pendingWasteLogs,
      approvedWasteAgg,
    ] = await Promise.all([
      this.prisma.user.findMany({
        where: { cohortId, role: Role.STUDENT, deletedAt: null },
        select: {
          id: true,
          firstName: true,
          username: true,
          lifetimeGreenPoints: true,
          streakCount: true,
          streakLastDate: true,
        },
        orderBy: { lifetimeGreenPoints: 'desc' },
      }),
      this.prisma.lessonCompletion.count({
        where: { user: { cohortId, deletedAt: null } },
      }),
      this.prisma.wasteLogEntry.count({
        where: { cohortId, status: WasteLogStatus.PENDING },
      }),
      this.prisma.wasteLogEntry.aggregate({
        where: { cohortId, status: WasteLogStatus.APPROVED },
        _sum: { bagCount: true },
        _count: { id: true },
      }),
    ]);

    const totalStudents = students.length;
    const activeStudents7d = students.filter(
      (s) => s.streakLastDate && s.streakLastDate >= sevenDaysAgo,
    ).length;
    const totalEp = students.reduce(
      (sum, s) => sum + s.lifetimeGreenPoints,
      0,
    );
    const averageEp =
      totalStudents > 0 ? Math.round(totalEp / totalStudents) : 0;
    const averageStreak =
      totalStudents > 0
        ? Number(
            (
              students.reduce((sum, s) => sum + s.streakCount, 0) /
              totalStudents
            ).toFixed(1),
          )
        : 0;

    return {
      cohortId,
      totalStudents,
      activeStudents7d,
      lessonsCompleted,
      averageEp,
      averageStreak,
      pendingWasteLogs,
      approvedWasteLogs: approvedWasteAgg._count.id,
      approvedBags: approvedWasteAgg._sum.bagCount ?? 0,
      topStudents: students.slice(0, 3),
    };
  }
}
