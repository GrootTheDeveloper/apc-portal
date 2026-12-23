-- CreateEnum
CREATE TYPE "LedgerKind" AS ENUM ('INCOME', 'EXPENSE');

-- AlterEnum
ALTER TYPE "FilePurpose" ADD VALUE 'RECEIPT';

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "budget" INTEGER;

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" TEXT NOT NULL,
    "kind" "LedgerKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "occurredOn" TIMESTAMP(3) NOT NULL,
    "eventId" TEXT,
    "receiptId" TEXT,
    "createdById" TEXT NOT NULL,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ledger_entries_receiptId_key" ON "ledger_entries"("receiptId");

-- CreateIndex
CREATE INDEX "ledger_entries_occurredOn_idx" ON "ledger_entries"("occurredOn");

-- CreateIndex
CREATE INDEX "ledger_entries_eventId_idx" ON "ledger_entries"("eventId");

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "events"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "stored_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Số tiền là nguyên đồng, thu hay chi do cột kind quyết định
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_amount_check" CHECK ("amount" > 0);
ALTER TABLE "events" ADD CONSTRAINT "events_budget_check" CHECK ("budget" >= 0);
