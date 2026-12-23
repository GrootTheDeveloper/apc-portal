-- AlterTable
ALTER TABLE "stored_files" ADD COLUMN     "height" INTEGER,
ADD COLUMN     "smallWidths" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "width" INTEGER;
