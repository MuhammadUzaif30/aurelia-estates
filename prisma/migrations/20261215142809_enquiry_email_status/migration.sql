-- CreateEnum
CREATE TYPE "EmailStatus" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "Enquiry" ADD COLUMN     "autoReplySentAt" TIMESTAMP(3),
ADD COLUMN     "emailError" TEXT,
ADD COLUMN     "emailStatus" "EmailStatus" NOT NULL DEFAULT 'PENDING';

-- CreateIndex
CREATE INDEX "Enquiry_email_autoReplySentAt_idx" ON "Enquiry"("email", "autoReplySentAt");

-- CreateIndex
CREATE INDEX "Enquiry_emailStatus_idx" ON "Enquiry"("emailStatus");

-- Stored addresses are lower-cased from now on, so the per-address auto-reply limit
-- compares like with like; normalise existing rows the same way.
UPDATE "Enquiry" SET "email" = lower("email");
