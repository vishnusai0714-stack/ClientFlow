-- CreateTable
CREATE TABLE "job_locks" (
    "name" TEXT NOT NULL,
    "lockedUntil" TIMESTAMP(3),
    "lockedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "job_locks_pkey" PRIMARY KEY ("name")
);

-- CreateIndex
CREATE INDEX "enquiries_convertedAt_idx" ON "enquiries"("convertedAt");

-- CreateIndex
CREATE INDEX "enquiries_createdAt_idx" ON "enquiries"("createdAt");

-- CreateIndex
CREATE INDEX "follow_ups_createdAt_idx" ON "follow_ups"("createdAt");

-- CreateIndex
CREATE INDEX "follow_ups_completedAt_idx" ON "follow_ups"("completedAt");

-- CreateIndex
CREATE INDEX "projects_completedAt_idx" ON "projects"("completedAt");

-- CreateIndex
CREATE INDEX "tasks_createdAt_idx" ON "tasks"("createdAt");

-- CreateIndex
CREATE INDEX "tasks_completedAt_idx" ON "tasks"("completedAt");
