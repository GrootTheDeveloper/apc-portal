-- CreateEnum
CREATE TYPE "TwoFactorResetStatus" AS ENUM ('PENDING', 'DONE', 'CANCELLED');

-- CreateTable
CREATE TABLE "two_factor_resets" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" "TwoFactorResetStatus" NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "identityCheck" TEXT NOT NULL,
    "executedById" TEXT,
    "executedAt" TIMESTAMP(3),
    "cancelledById" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "two_factor_resets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "two_factor_resets_userId_idx" ON "two_factor_resets"("userId");

-- AddForeignKey
ALTER TABLE "two_factor_resets" ADD CONSTRAINT "two_factor_resets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "two_factor_resets" ADD CONSTRAINT "two_factor_resets_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "two_factor_resets" ADD CONSTRAINT "two_factor_resets_executedById_fkey" FOREIGN KEY ("executedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "two_factor_resets" ADD CONSTRAINT "two_factor_resets_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Viết tay: mỗi tài khoản tối đa một yêu cầu đang chờ, kể cả khi hai request tới cùng lúc (B6, RP-14).
CREATE UNIQUE INDEX "two_factor_resets_one_pending" ON "two_factor_resets"("userId") WHERE "status" = 'PENDING';
