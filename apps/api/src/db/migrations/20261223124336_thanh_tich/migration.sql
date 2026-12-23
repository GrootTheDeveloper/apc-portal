-- CreateEnum
CREATE TYPE "AchievementStatus" AS ENUM ('PENDING', 'APPROVED', 'RETURNED', 'ARCHIVED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "avatarCutout" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "showcaseHidden" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "showcasePins" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "achievements" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "organizer" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "proofUrl" TEXT,
    "status" "AchievementStatus" NOT NULL DEFAULT 'PENDING',
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "achievements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "achievements_status_createdAt_idx" ON "achievements"("status", "createdAt");

-- CreateIndex
CREATE INDEX "achievements_userId_idx" ON "achievements"("userId");

-- CreateIndex
CREATE INDEX "achievements_reviewedById_idx" ON "achievements"("reviewedById");

-- AddForeignKey
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievements" ADD CONSTRAINT "achievements_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

