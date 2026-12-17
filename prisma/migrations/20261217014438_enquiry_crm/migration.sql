-- AlterTable
ALTER TABLE "Enquiry" ADD COLUMN     "assignedAgentId" TEXT,
ADD COLUMN     "followUpAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Enquiry_followUpAt_idx" ON "Enquiry"("followUpAt");

-- AddForeignKey
ALTER TABLE "Enquiry" ADD CONSTRAINT "Enquiry_assignedAgentId_fkey" FOREIGN KEY ("assignedAgentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
