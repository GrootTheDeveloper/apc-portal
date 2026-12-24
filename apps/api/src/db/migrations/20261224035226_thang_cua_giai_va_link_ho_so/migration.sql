-- AlterTable
ALTER TABLE "achievements" ADD COLUMN     "month" INTEGER;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "links" TEXT[] DEFAULT ARRAY[]::TEXT[];
