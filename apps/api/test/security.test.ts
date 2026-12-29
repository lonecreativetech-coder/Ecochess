import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { FacilitatorService } from '../src/facilitator/facilitator.service.js';
import { EventsService } from '../src/events/events.service.js';
import { AdminService } from '../src/admin/admin.service.js';
import { OtpService } from '../src/auth/otp.service.js';
import { hashOtp } from '../src/auth/hash.js';
import { WasteLogsService } from '../src/waste-logs/waste-logs.service.js';
import { ProgressionService } from '../src/lessons/progression.service.js';
import { EventRegistrationStatus, Role } from '../src/generated/prisma/client.js';

test('FacilitatorService enforces cohort-scoped access on event attendees and attendance marking', async () => {
  const mockPrisma = {
    event: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'evt-b'
          ? {
              id: 'evt-b',
              title: 'School B Cleanup',
              date: new Date(),
              venue: 'Hall B',
              targetAll: false,
              targets: [{ cohortId: 'cohort-b', schoolId: 'school-b' }],
              epReward: 10,
              gpReward: 20,
            }
          : {
              id: 'evt-all',
              title: 'All Schools',
              date: new Date(),
              venue: 'Hall A',
              targetAll: true,
              targets: [],
              epReward: 10,
              gpReward: 20,
            },
    },
    cohortFacilitator: {
      findMany: async () => [{ cohort: { id: 'cohort-a', schoolId: 'school-a' } }],
    },
    eventRegistration: {
      findMany: async ({ where }: { where: Record<string, unknown> }) => {
        // Verify cohort scoping filter is passed for facilitator
        assert.deepEqual(where.user, { cohortId: { in: ['cohort-a'] } });
        return [{ id: 'reg-a', userId: 'stu-a', status: EventRegistrationStatus.REGISTERED }];
      },
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        eventRegistration: {
          findUnique: async () => ({
            id: 'reg-b',
            userId: 'stu-b',
            status: EventRegistrationStatus.REGISTERED,
            user: { cohortId: 'cohort-b' },
          }),
        },
      }),
  };

  const service = new FacilitatorService(
    mockPrisma as never,
    new ProgressionService(),
  );

  // Authorized: Cohort A facilitator sees Cohort A-scoped attendees on targetAll event
  const okRes = await service.getEventAttendees('fac-a', Role.FACILITATOR, 'evt-all');
  assert.equal(okRes.attendees.length, 1);

  // Unauthorized: Cohort A facilitator blocked from School B event
  await assert.rejects(
    () => service.getEventAttendees('fac-a', Role.FACILITATOR, 'evt-b'),
    ForbiddenException,
  );

  // Unauthorized: Cohort A facilitator cannot mark Cohort B student attendance
  await assert.rejects(
    () =>
      service.markEventAttendance('fac-a', Role.FACILITATOR, 'evt-all', [
        { userId: 'stu-b', status: 'ATTENDED' },
      ]),
    ForbiddenException,
  );

  // Validation: Invalid status is rejected rather than coerced
  await assert.rejects(
    () =>
      service.markEventAttendance('fac-a', Role.FACILITATOR, 'evt-all', [
        { userId: 'stu-a', status: 'BOGUS' },
      ]),
    BadRequestException,
  );
});

test('EventsService enforces EventTarget scoping and under-18 guardian/emergency contact requirements', async () => {
  let lastWhere: Record<string, unknown> | null = null;
  const mockPrisma = {
    user: {
      findUnique: async () => ({
        id: 'stu-a',
        ageBand: '12_14',
        deletedAt: null,
        cohort: { id: 'cohort-a', schoolId: 'school-a' },
      }),
    },
    event: {
      findFirst: async ({ where }: { where: Record<string, unknown> }) => {
        lastWhere = where;
        if (where.id === 'evt-other-school') return null;
        return {
          id: 'evt-open',
          title: 'Open Meetup',
          date: new Date(Date.now() + 86_400_000),
          registrationDeadline: null,
          requiresCode: false,
          maxCapacity: 50,
          currentRegistrations: 0,
        };
      },
    },
    eventRegistration: {
      findUnique: async () => null,
      upsert: async () => ({ id: 'reg-ok' }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn(mockPrisma),
  };

  const service = new EventsService(mockPrisma as never);

  // Unauthorized/untargeted event returns NotFound with OR filter applied
  await assert.rejects(
    () => service.getOne('stu-a', 'evt-other-school'),
    NotFoundException,
  );
  assert.ok(Array.isArray((lastWhere as { OR?: unknown[] } | null)?.OR));

  // Minor without guardianTermsAccepted is rejected
  await assert.rejects(
    () =>
      service.register('stu-a', 'evt-open', {
        guardianTermsAccepted: false,
        emergencyContactName: 'Parent',
        emergencyContactPhone: '08012345678',
      }),
    BadRequestException,
  );

  // Minor without emergency contact phone is rejected
  await assert.rejects(
    () =>
      service.register('stu-a', 'evt-open', {
        guardianTermsAccepted: true,
        emergencyContactName: 'Parent',
        emergencyContactPhone: '123',
      }),
    BadRequestException,
  );
});

test('AdminService blocks PROGRAM_ADMIN privilege escalation and wipes PII + files on anonymize', async () => {
  const prevHash = process.env.HASH_SECRET;
  process.env.HASH_SECRET = 'test-hash-secret-at-least-32-chars-long';

  const captured: { data: Record<string, unknown> | null } = { data: null };
  const mockPrisma = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === 'target-student'
          ? {
              id: 'target-student',
              role: Role.STUDENT,
              cohortId: 'cohort-a',
              phone: '+2348000000001',
              deletedAt: null,
            }
          : {
              id: 'target-admin',
              role: Role.PROGRAM_ADMIN,
              cohortId: null,
              phone: '+2348000000003',
              deletedAt: null,
            },
    },
    wasteLogEntry: {
      findMany: async () => [],
      updateMany: async () => ({ count: 0 }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        user: {
          update: async ({ data }: { data: Record<string, unknown> }) => {
            captured.data = data;
            return { id: 'target-student', ...data };
          },
        },
        wasteLogEntry: { updateMany: async () => ({ count: 0 }) },
        auditLog: { create: async () => ({}) },
      }),
  };

  const mockTokens = { revokeAllForUser: async () => {} };
  const admin = new AdminService(mockPrisma as never, mockTokens as never);

  // Unauthorized: PROGRAM_ADMIN cannot escalate user to TECHNICAL_ADMIN
  await assert.rejects(
    () =>
      admin.updateUser('actor-1', Role.PROGRAM_ADMIN, 'target-student', {
        role: 'TECHNICAL_ADMIN',
      }),
    ForbiddenException,
  );

  // Unauthorized: invalid role rejected
  await assert.rejects(
    () =>
      admin.updateUser('actor-1', Role.TECHNICAL_ADMIN, 'target-student', {
        role: 'SUPER_GOD',
      }),
    BadRequestException,
  );

  // Authorized anonymization scrubs firstName, lastName, username, name, ageBand
  await admin.anonymizeUser('actor-1', 'target-student');
  assert.equal(captured.data?.firstName, null);
  assert.equal(captured.data?.lastName, null);
  assert.equal(captured.data?.username, null);
  assert.equal(captured.data?.name, null);
  assert.equal(captured.data?.ageBand, null);
  assert.ok(String(captured.data?.phone).startsWith('anon:'));

  process.env.HASH_SECRET = prevHash;
});

test('OtpService scopes purposes and rate-limits verification attempts', async () => {
  const prevHash = process.env.HASH_SECRET;
  process.env.HASH_SECRET = 'test-hash-secret-at-least-32-chars-long';

  const loginOtpHash = hashOtp('+2348000000001', '123456');
  const mockPrisma = {
    otpCode: {
      findFirst: async ({ where }: { where: { purpose: string } }) =>
        where.purpose === 'LOGIN'
          ? {
              id: 'otp-1',
              identifier: '+2348000000001',
              purpose: 'LOGIN',
              codeHash: loginOtpHash,
              expiresAt: new Date(Date.now() + 60_000),
              attempts: 0,
              consumedAt: null,
            }
          : null,
      updateMany: async () => ({ count: 1 }),
    },
  };

  const otp = new OtpService(mockPrisma as never);

  // Rejects LOGIN OTP when used for DELETE_ACCOUNT purpose
  await assert.rejects(
    () =>
      otp.verifyCode(
        '+2348000000001',
        '123456',
        '10.0.0.1',
        'DELETE_ACCOUNT',
      ),
    UnauthorizedException,
  );

  // Rejects excess verify requests from same IP (>20)
  for (let i = 0; i < 20; i++) {
    await otp.verifyCode('+2348000000001', '123456', '10.0.0.2', 'LOGIN');
  }
  await assert.rejects(
    () => otp.verifyCode('+2348000000001', '123456', '10.0.0.2', 'LOGIN'),
    (err: unknown) => err instanceof HttpException && err.getStatus() === 429,
  );

  process.env.HASH_SECRET = prevHash;
});

test('WasteLogsService rejects spoofed MIME uploads and strips EXIF metadata from JPEGs', async () => {
  const mockPrisma = {
    user: {
      findUnique: async () => ({
        id: 'stu-1',
        cohortId: 'cohort-1',
        deletedAt: null,
      }),
    },
    consentRecord: {
      findFirst: async () => ({ id: 'c1' }),
    },
    appConfig: {
      findUnique: async () => ({ key: 'ecoscan_max_sachets', value: 100 }),
    },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        wasteLogEntry: {
          create: async ({ data }: { data: Record<string, unknown> }) => ({
            id: 'wl-1',
            ...data,
          }),
        },
        auditLog: { create: async () => ({}) },
      }),
  };

  const service = new WasteLogsService(
    mockPrisma as never,
    new ProgressionService(),
  );

  // Reject spoofed file claiming image/jpeg with plain text bytes
  const fakeBuf = Buffer.from('not-actually-an-image');
  await assert.rejects(
    () =>
      service.submit('stu-1', 5, {
        buffer: fakeBuf,
        mimetype: 'image/jpeg',
        size: fakeBuf.length,
        originalname: 'fake.jpg',
      }),
    BadRequestException,
  );

  // Valid minimal JPEG with APP1 EXIF/GPS segment + SOS payload -> APP1 stripped cleanly
  const exifPayload = Buffer.from('Exif\0\0GPS_TEST_LAT_LONG');
  const app1Len = Buffer.alloc(2);
  app1Len.writeUInt16BE(2 + exifPayload.length, 0);
  const jpegWithExif = Buffer.concat([
    Buffer.from([0xff, 0xd8]), // SOI
    Buffer.from([0xff, 0xe1]), // APP1 (EXIF)
    app1Len,
    exifPayload,
    Buffer.from([0xff, 0xda, 0x00, 0x04, 0x00, 0x00, 0xff, 0xd9]), // SOS + EOI
  ]);

  const saved = (await service.submit('stu-1', 5, {
    buffer: jpegWithExif,
    mimetype: 'image/jpeg',
    size: jpegWithExif.length,
    originalname: 'photo.jpg',
  })) as { photoRef: string };

  assert.ok(saved.photoRef.startsWith('/uploads/waste-logs/'));
  const diskPath = join(
    process.cwd(),
    'uploads',
    'waste-logs',
    basename(saved.photoRef),
  );
  const written = await readFile(diskPath);
  assert.equal(written.includes(Buffer.from('GPS_TEST_LAT_LONG')), false);
  assert.equal(written[0], 0xff);
  assert.equal(written[1], 0xd8);
  await unlink(diskPath).catch(() => {});

  // Unauthorized role blocked from getCohortTotals
  await assert.rejects(
    () => service.getCohortTotals('admin-c', Role.CONTENT_ADMIN, 'cohort-1'),
    ForbiddenException,
  );
});
