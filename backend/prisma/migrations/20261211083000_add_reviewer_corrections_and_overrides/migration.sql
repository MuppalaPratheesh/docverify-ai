-- AlterTable
ALTER TABLE "review_actions"
ADD COLUMN "verificationReportId" TEXT,
ADD COLUMN "aiSuggestedStatus" TEXT,
ADD COLUMN "overrideAction" TEXT,
ADD COLUMN "overrideReason" TEXT;

-- CreateTable
CREATE TABLE "reviewer_corrections" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "verificationReportId" TEXT,
    "documentId" TEXT,
    "reviewerId" TEXT NOT NULL,
    "fieldName" TEXT NOT NULL,
    "originalAiValue" TEXT,
    "correctedValue" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviewer_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reviewer_corrections_applicationId_idx" ON "reviewer_corrections"("applicationId");

-- CreateIndex
CREATE INDEX "reviewer_corrections_verificationReportId_idx" ON "reviewer_corrections"("verificationReportId");

-- CreateIndex
CREATE INDEX "reviewer_corrections_reviewerId_idx" ON "reviewer_corrections"("reviewerId");

-- CreateIndex
CREATE INDEX "reviewer_corrections_createdAt_idx" ON "reviewer_corrections"("createdAt");

-- AddForeignKey
ALTER TABLE "reviewer_corrections" ADD CONSTRAINT "reviewer_corrections_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_corrections" ADD CONSTRAINT "reviewer_corrections_verificationReportId_fkey" FOREIGN KEY ("verificationReportId") REFERENCES "verification_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_corrections" ADD CONSTRAINT "reviewer_corrections_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
