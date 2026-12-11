-- CreateTable
CREATE TABLE "reviewer_question_logs" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "insufficientEvidence" BOOLEAN NOT NULL DEFAULT false,
    "retrievedSourceIds" JSONB NOT NULL,
    "citations" JSONB NOT NULL,
    "modelName" TEXT NOT NULL,
    "promptName" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviewer_question_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reviewer_question_logs_applicationId_idx" ON "reviewer_question_logs"("applicationId");

-- CreateIndex
CREATE INDEX "reviewer_question_logs_reviewerId_idx" ON "reviewer_question_logs"("reviewerId");

-- CreateIndex
CREATE INDEX "reviewer_question_logs_createdAt_idx" ON "reviewer_question_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "reviewer_question_logs" ADD CONSTRAINT "reviewer_question_logs_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviewer_question_logs" ADD CONSTRAINT "reviewer_question_logs_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
