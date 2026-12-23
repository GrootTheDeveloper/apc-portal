-- AlterEnum
ALTER TYPE "FilePurpose" ADD VALUE 'ACHIEVEMENT_PROOF';

-- CreateTable
CREATE TABLE "achievement_proofs" (
    "id" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,
    "storedFileId" TEXT NOT NULL,
    "order" INTEGER NOT NULL,

    CONSTRAINT "achievement_proofs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "achievement_proofs_achievementId_idx" ON "achievement_proofs"("achievementId");

-- CreateIndex
CREATE INDEX "achievement_proofs_storedFileId_idx" ON "achievement_proofs"("storedFileId");

-- AddForeignKey
ALTER TABLE "achievement_proofs" ADD CONSTRAINT "achievement_proofs_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "achievements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "achievement_proofs" ADD CONSTRAINT "achievement_proofs_storedFileId_fkey" FOREIGN KEY ("storedFileId") REFERENCES "stored_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

