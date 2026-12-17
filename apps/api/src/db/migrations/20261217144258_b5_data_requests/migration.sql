-- CreateEnum
CREATE TYPE "DataRequestType" AS ENUM ('EXPORT', 'CORRECTION', 'DELETION');

-- CreateEnum
CREATE TYPE "DataRequestStatus" AS ENUM ('NEW', 'PROCESSING', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "DataScope" AS ENUM ('PROFILE', 'ACTIVITY', 'RECRUITMENT', 'CONSENT');

-- CreateTable
CREATE TABLE "data_requests" (
    "id" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "type" "DataRequestType" NOT NULL,
    "reason" TEXT NOT NULL,
    "scopes" "DataScope"[],
    "status" "DataRequestStatus" NOT NULL DEFAULT 'NEW',
    "rejectReason" TEXT,
    "result" TEXT,
    "handledById" TEXT,
    "exportFileId" TEXT,
    "processingAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "data_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "data_requests_exportFileId_key" ON "data_requests"("exportFileId");

-- CreateIndex
CREATE INDEX "data_requests_requesterId_createdAt_idx" ON "data_requests"("requesterId", "createdAt");

-- CreateIndex
CREATE INDEX "data_requests_status_createdAt_idx" ON "data_requests"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_handledById_fkey" FOREIGN KEY ("handledById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_requests" ADD CONSTRAINT "data_requests_exportFileId_fkey" FOREIGN KEY ("exportFileId") REFERENCES "export_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
