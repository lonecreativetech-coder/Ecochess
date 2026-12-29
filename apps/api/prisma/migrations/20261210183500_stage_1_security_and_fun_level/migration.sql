-- Stage 1 Remediation Migration: User.funLevel, OtpCode.purpose, EventTarget indexes
-- Safe additive migration (non-destructive, uses IF NOT EXISTS)

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "funLevel" TEXT;

ALTER TABLE "OtpCode" ADD COLUMN IF NOT EXISTS "purpose" TEXT NOT NULL DEFAULT 'LOGIN';

CREATE INDEX IF NOT EXISTS "EventTarget_schoolId_idx" ON "EventTarget"("schoolId");
CREATE INDEX IF NOT EXISTS "EventTarget_cohortId_idx" ON "EventTarget"("cohortId");

-- Rollback:
-- DROP INDEX IF EXISTS "EventTarget_cohortId_idx";
-- DROP INDEX IF EXISTS "EventTarget_schoolId_idx";
-- ALTER TABLE "OtpCode" DROP COLUMN IF EXISTS "purpose";
-- ALTER TABLE "User" DROP COLUMN IF EXISTS "funLevel";
