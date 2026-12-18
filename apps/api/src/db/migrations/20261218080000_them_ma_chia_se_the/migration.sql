-- AlterTable
ALTER TABLE "users" ADD COLUMN     "shareCode" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "users_shareCode_key" ON "users"("shareCode");
