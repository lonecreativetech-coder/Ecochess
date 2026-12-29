import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  AnnouncementType,
  BadgeCriteriaType,
  ConsentType,
  EventType,
  JoinCodeType,
  LessonTrack,
  PrismaClient,
  Role,
} from '../generated/prisma/client.js';

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set. Check apps/api/.env');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });

  try {
    // 1. School & Cohorts
    const school = await prisma.school.upsert({
      where: { id: '00000000-0000-0000-0000-000000000001' },
      update: {},
      create: {
        id: '00000000-0000-0000-0000-000000000001',
        name: 'Festard Schools',
        location: 'Festac Town, Lagos',
        lga: 'Amuwo-Odofin',
        state: 'Lagos',
      },
    });

    const cohortA = await prisma.cohort.upsert({
      where: { id: '00000000-0000-0000-0000-000000000011' },
      update: {},
      create: {
        id: '00000000-0000-0000-0000-000000000011',
        name: 'Cohort A',
        schoolId: school.id,
        academicYear: '2026',
      },
    });

    const cohortB = await prisma.cohort.upsert({
      where: { id: '00000000-0000-0000-0000-000000000012' },
      update: {},
      create: {
        id: '00000000-0000-0000-0000-000000000012',
        name: 'Cohort B',
        schoolId: school.id,
        academicYear: '2026',
      },
    });

    // 2. Users (one per role)
    const facilitator = await prisma.user.upsert({
      where: { phone: '+2348000000002' },
      update: { firstName: 'Ada', lastName: 'Okafor', username: 'AdaFacilitator' },
      create: {
        name: 'Ada Okafor',
        firstName: 'Ada',
        lastName: 'Okafor',
        username: 'AdaFacilitator',
        phone: '+2348000000002',
        role: Role.FACILITATOR,
      },
    });

    await prisma.cohortFacilitator.upsert({
      where: {
        cohortId_userId: { cohortId: cohortA.id, userId: facilitator.id },
      },
      update: {},
      create: { cohortId: cohortA.id, userId: facilitator.id },
    });

    const student = await prisma.user.upsert({
      where: { phone: '+2348000000001' },
      update: {
        firstName: 'Tolu',
        lastName: 'Adeyemi',
        username: 'SwiftBeaver1',
      },
      create: {
        name: 'Tolu Adeyemi',
        firstName: 'Tolu',
        lastName: 'Adeyemi',
        username: 'SwiftBeaver1',
        phone: '+2348000000001',
        ageBand: '12_14',
        avatarId: 'beaver_1',
        role: Role.STUDENT,
        cohortId: cohortA.id,
      },
    });

    const existingConsent = await prisma.consentRecord.findFirst({
      where: { userId: student.id, consentType: ConsentType.DATA_PROCESSING },
    });
    if (!existingConsent) {
      await prisma.consentRecord.create({
        data: {
          userId: student.id,
          consentType: ConsentType.DATA_PROCESSING,
          noticeVersion: '1.0',
          ageBand: '12_14',
        },
      });
    }

    const adminUsers: Array<{
      name: string;
      firstName: string;
      lastName: string;
      phone: string;
      role: Role;
    }> = [
      {
        name: 'Program Admin',
        firstName: 'Program',
        lastName: 'Admin',
        phone: '+2348000000003',
        role: Role.PROGRAM_ADMIN,
      },
      {
        name: 'Ops Admin',
        firstName: 'Ops',
        lastName: 'Admin',
        phone: '+2348000000004',
        role: Role.OPERATIONS_ADMIN,
      },
      {
        name: 'Content Admin',
        firstName: 'Content',
        lastName: 'Admin',
        phone: '+2348000000005',
        role: Role.CONTENT_ADMIN,
      },
      {
        name: 'Tech Admin',
        firstName: 'Tech',
        lastName: 'Admin',
        phone: '+2348000000006',
        role: Role.TECHNICAL_ADMIN,
      },
    ];
    for (const u of adminUsers) {
      await prisma.user.upsert({
        where: { phone: u.phone },
        update: {},
        create: u,
      });
    }

    // 3. Sample Join Code
    await prisma.joinCode.upsert({
      where: { code: 'FEST-2026' },
      update: {},
      create: {
        code: 'FEST-2026',
        cohortId: cohortA.id,
        createdById: facilitator.id,
        type: JoinCodeType.MULTI_USE,
        expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      },
    });

    // 4. Lessons
    const lessons = [
      {
        id: '00000000-0000-0000-0000-000000000101',
        title: 'Chess Tactics: The Fork',
        track: LessonTrack.CHESS_TACTICS,
        order: 1,
        xpValue: 50,
        contentPayload: {
          cards: [
            { type: 'text', body: 'A fork attacks two pieces at once.' },
            {
              type: 'multiple_choice',
              question: 'Which piece is famous for royal forks?',
              options: ['Knight', 'Pawn', 'King'],
              answer: 'Knight',
            },
          ],
        },
      },
      {
        id: '00000000-0000-0000-0000-000000000102',
        title: 'Chess Tactics: The Pin',
        track: LessonTrack.CHESS_TACTICS,
        order: 2,
        xpValue: 50,
        contentPayload: {
          cards: [
            {
              type: 'text',
              body: 'A pin traps a piece in front of a more valuable one.',
            },
          ],
        },
      },
      {
        id: '00000000-0000-0000-0000-000000000201',
        title: 'Where Does a Sachet Go?',
        track: LessonTrack.ECO_LITERACY,
        order: 1,
        xpValue: 50,
        contentPayload: {
          cards: [
            {
              type: 'text',
              body: 'Plastic sachets can be collected and upcycled into chess pieces.',
            },
          ],
        },
      },
      {
        id: '00000000-0000-0000-0000-000000000202',
        title: 'Sorting Waste at School',
        track: LessonTrack.ECO_LITERACY,
        order: 2,
        xpValue: 50,
        contentPayload: {
          cards: [
            {
              type: 'text',
              body: 'Keep clean sachets separate from organic waste.',
            },
          ],
        },
      },
    ];
    for (const l of lessons) {
      await prisma.lesson.upsert({
        where: { id: l.id },
        update: {},
        create: l,
      });
    }

    // 5. Puzzles (first marked as daily)
    const puzzles = [
      {
        id: '00000000-0000-0000-0000-000000000301',
        title: 'Find the Knight Fork',
        difficultyTier: 1,
        boardPosition: '2r3k1/5p1p/8/3N4/8/8/8/4K3 w - - 0 1',
        solution: ['Ne7+'],
        hintText:
          'Move your knight from d5 to fork the Black king on g8 and rook on c8.',
        xpValue: 25,
        isDaily: true,
      },
      {
        id: '00000000-0000-0000-0000-000000000302',
        title: 'Back Rank Mate in 1',
        difficultyTier: 2,
        boardPosition: '6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1',
        solution: ['Ra8#'],
        hintText: 'The black king has no escape squares on the back rank.',
        xpValue: 35,
        isDaily: false,
      },
    ];
    for (const p of puzzles) {
      await prisma.puzzle.upsert({
        where: { id: p.id },
        update: {
          title: p.title,
          difficultyTier: p.difficultyTier,
          boardPosition: p.boardPosition,
          solution: p.solution,
          hintText: p.hintText,
          xpValue: p.xpValue,
          isDaily: p.isDaily,
        },
        create: p,
      });
    }

    // 6. Upcoming Event (relative to now)
    await prisma.event.upsert({
      where: { id: '00000000-0000-0000-0000-000000000401' },
      update: {},
      create: {
        id: '00000000-0000-0000-0000-000000000401',
        title: 'Inter-School EcoChess Meetup',
        description: 'Friendly rapid games and sachet collection drive.',
        type: EventType.TOURNAMENT,
        date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        venue: 'Festard Schools Main Hall',
        maxCapacity: 50,
        requiresCode: true,
        eventCode: 'FEST-EVT1',
        gpReward: 15,
        epReward: 15,
        targetAll: true,
        createdById: facilitator.id,
      },
    });

    // 7. Announcements (relative to now)
    await prisma.announcement.upsert({
      where: { id: '00000000-0000-0000-0000-000000000501' },
      update: {},
      create: {
        id: '00000000-0000-0000-0000-000000000501',
        title: 'Welcome to EcoChess!',
        excerpt: 'Complete your first puzzle and log sachets to earn EP & GP.',
        body: 'Welcome to EcoChess! Every lesson and puzzle earns Eco Points (EP) for your Beaver Journey, and every approved EcoScan log earns Green Points (GP) plus an EP bonus.',
        type: AnnouncementType.URGENT,
        isPinned: true,
        publishAt: new Date(Date.now() - 60 * 60 * 1000),
        createdById: facilitator.id,
      },
    });

    // 8. MVP Badges
    const badges = [
      {
        slug: 'first_lesson',
        name: 'First Steps',
        description: 'Completed your first lesson',
        iconRef: 'badges/first_lesson.png',
        criteriaType: BadgeCriteriaType.LESSON_COUNT,
        criteriaValue: 1,
      },
      {
        slug: 'eco_starter',
        name: 'Eco Starter',
        description: 'Logged your first approved waste collection',
        iconRef: 'badges/eco_starter.png',
        criteriaType: BadgeCriteriaType.WASTE_LOG_COUNT,
        criteriaValue: 1,
      },
      {
        slug: 'week_warrior',
        name: 'Week Warrior',
        description: 'Maintained a 7-day learning streak',
        iconRef: 'badges/week_warrior.png',
        criteriaType: BadgeCriteriaType.STREAK_DAYS,
        criteriaValue: 7,
      },
      {
        slug: 'rank_sapling',
        name: 'Sapling',
        description: 'Reached Sapling rank (500 EP)',
        iconRef: 'badges/sapling.png',
        criteriaType: BadgeCriteriaType.RANK_REACHED,
        criteriaValue: 2,
      },
      {
        slug: 'rank_dam_builder',
        name: 'Dam Builder',
        description: 'Reached Dam Builder rank (1,500 EP)',
        iconRef: 'badges/dam_builder.png',
        criteriaType: BadgeCriteriaType.RANK_REACHED,
        criteriaValue: 3,
      },
      {
        slug: 'rank_ocean_guardian',
        name: 'Ocean Guardian',
        description: 'Reached Ocean Guardian rank (13,000 EP)',
        iconRef: 'badges/ocean_guardian.png',
        criteriaType: BadgeCriteriaType.RANK_REACHED,
        criteriaValue: 6,
      },
    ];
    for (const b of badges) {
      await prisma.badge.upsert({
        where: { slug: b.slug },
        update: { name: b.name, description: b.description },
        create: b,
      });
    }

    // 9. Default AppConfig
    const configs: Array<{ key: string; value: object | number | string }> = [
      { key: 'streak_freeze_cost', value: 50 },
      { key: 'streak_freeze_max', value: 2 },
      { key: 'ecoscan_gp_per_log', value: 20 },
      { key: 'ecoscan_ep_bonus', value: 10 },
      { key: 'min_active_students_school_board', value: 5 },
      { key: 'privacy_notice_version', value: '1.0' },
      {
        key: 'ecoscan_conversion_rate',
        value: { sachetsPerBag: 50, sachetsPerPiece: 500 },
      },
    ];
    for (const c of configs) {
      await prisma.appConfig.upsert({
        where: { key: c.key },
        update: {},
        create: { key: c.key, value: c.value as object },
      });
    }

    console.log(
      `Seeded: ${school.name}, ${cohortA.name}, ${cohortB.name}, 6 users, 4 lessons, 2 puzzles, 1 event, 1 announcement, 6 badges.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
