-- CreateTable
CREATE TABLE "verification_reports" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "runById" TEXT,
    "overallStatus" TEXT NOT NULL,
    "advisoryNotice" TEXT NOT NULL,
    "authenticityClaimed" BOOLEAN NOT NULL DEFAULT false,
    "autoDecisionApplied" BOOLEAN NOT NULL DEFAULT false,
    "modelName" TEXT NOT NULL,
    "promptName" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "checks" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "verification_reports_applicationId_idx" ON "verification_reports"("applicationId");

-- CreateIndex
CREATE INDEX "verification_reports_createdAt_idx" ON "verification_reports"("createdAt");

-- AddForeignKey
ALTER TABLE "verification_reports" ADD CONSTRAINT "verification_reports_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;
