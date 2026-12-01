/*
  Warnings:

  - A unique constraint covering the columns `[username]` on the table `User` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "AnnouncementType" AS ENUM ('URGENT', 'WORKSHOP', 'EVENT', 'OFFER', 'NEWS');

-- CreateEnum
CREATE TYPE "GpTransactionType" AS ENUM ('ECOSCAN_REWARD', 'EVENT_REWARD', 'STREAK_FREEZE_SPEND', 'ADMIN_ADJUSTMENT');

-- AlterTable
ALTER TABLE "ConsentRecord" ADD COLUMN     "ageBand" TEXT,
ADD COLUMN     "noticeVersion" TEXT NOT NULL DEFAULT '1.0',
ALTER COLUMN "guardianName" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "epReward" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "eventCode" TEXT,
ADD COLUMN     "formSchema" JSONB,
ADD COLUMN     "gpReward" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "registrationDeadline" TIMESTAMP(3),
ADD COLUMN     "requiresCode" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "EventRegistration" ADD COLUMN     "answers" JSONB,
ADD COLUMN     "contactPhone" TEXT,
ADD COLUMN     "emergencyContactName" TEXT,
ADD COLUMN     "emergencyContactPhone" TEXT,
ADD COLUMN     "guardianTermsAccepted" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "LeaderboardEntry" ADD COLUMN     "activeStudentCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "avatarId" TEXT,
ADD COLUMN     "averageEp" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Puzzle" ADD COLUMN     "isDaily" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "autoProtectStreak" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "avatarId" TEXT NOT NULL DEFAULT 'beaver_1',
ADD COLUMN     "chessLevel" TEXT,
ADD COLUMN     "epMonthKey" TEXT,
ADD COLUMN     "epMonthly" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "firstGoal" TEXT,
ADD COLUMN     "firstName" TEXT,
ADD COLUMN     "hapticsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lastAutoFreezeDate" TIMESTAMP(3),
ADD COLUMN     "lastName" TEXT,
ADD COLUMN     "reduceMotion" BOOLEAN,
ADD COLUMN     "reminderTime" TEXT,
ADD COLUMN     "soundEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "username" TEXT,
ADD COLUMN     "usernameUpdatedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "WasteLogEntry" ADD COLUMN     "epAwarded" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "gpAwarded" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "excerpt" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "type" "AnnouncementType" NOT NULL DEFAULT 'NEWS',
    "isPinned" BOOLEAN NOT NULL DEFAULT false,
    "imageUrl" TEXT,
    "deepLink" TEXT,
    "publishAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "audience" TEXT NOT NULL DEFAULT 'ALL',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementRead" (
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementRead_pkey" PRIMARY KEY ("announcementId","userId")
);

-- CreateTable
CREATE TABLE "GpTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "type" "GpTransactionType" NOT NULL,
    "description" TEXT NOT NULL,
    "referenceId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GpTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Announcement_isPinned_publishAt_idx" ON "Announcement"("isPinned", "publishAt");

-- CreateIndex
CREATE INDEX "AnnouncementRead_userId_idx" ON "AnnouncementRead"("userId");

-- CreateIndex
CREATE INDEX "GpTransaction_userId_createdAt_idx" ON "GpTransaction"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");

-- AddForeignKey
ALTER TABLE "Announcement" ADD CONSTRAINT "Announcement_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementRead" ADD CONSTRAINT "AnnouncementRead_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementRead" ADD CONSTRAINT "AnnouncementRead_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GpTransaction" ADD CONSTRAINT "GpTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
