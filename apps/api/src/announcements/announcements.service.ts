import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AnnouncementType } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class AnnouncementsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async listForUser(userId: string) {
    const now = new Date();
    const [items, reads] = await Promise.all([
      this.prisma.announcement.findMany({
        where: {
          publishAt: { lte: now },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        orderBy: [{ isPinned: 'desc' }, { publishAt: 'desc' }],
      }),
      this.prisma.announcementRead.findMany({
        where: { userId },
        select: { announcementId: true },
      }),
    ]);

    const readSet = new Set(reads.map((r) => r.announcementId));
    const mapped = items.map((a) => ({
      ...a,
      isRead: readSet.has(a.id),
    }));
    const unreadCount = mapped.filter((a) => !a.isRead).length;

    return { items: mapped, unreadCount };
  }

  async markRead(userId: string, announcementId: string) {
    const exists = await this.prisma.announcement.findUnique({
      where: { id: announcementId },
      select: { id: true },
    });
    if (!exists) {
      throw new NotFoundException('Announcement not found.');
    }

    await this.prisma.announcementRead.upsert({
      where: {
        announcementId_userId: { announcementId, userId },
      },
      create: { announcementId, userId },
      update: {},
    });

    return { read: true, announcementId };
  }

  async create(createdById: string, input: Record<string, unknown>) {
    const title = typeof input.title === 'string' ? input.title.trim() : '';
    const excerpt =
      typeof input.excerpt === 'string' ? input.excerpt.trim() : '';
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    if (!title || !excerpt || !body) {
      throw new BadRequestException('title, excerpt, and body are required.');
    }

    const typeRaw =
      typeof input.type === 'string' ? input.type.trim().toUpperCase() : 'NEWS';
    const type = Object.values(AnnouncementType).includes(
      typeRaw as AnnouncementType,
    )
      ? (typeRaw as AnnouncementType)
      : AnnouncementType.NEWS;

    return this.prisma.announcement.create({
      data: {
        title,
        excerpt,
        body,
        type,
        isPinned: input.isPinned === true,
        imageUrl:
          typeof input.imageUrl === 'string' ? input.imageUrl.trim() : null,
        deepLink:
          typeof input.deepLink === 'string' ? input.deepLink.trim() : null,
        expiresAt:
          typeof input.expiresAt === 'string'
            ? new Date(input.expiresAt)
            : null,
        audience:
          typeof input.audience === 'string' ? input.audience.trim() : 'ALL',
        createdById,
      },
    });
  }
}
