-- CreateTable
CREATE TABLE "SyncLog" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "jurisdiction" TEXT NOT NULL,
    "cycle" INTEGER,
    "finishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "raceCount" INTEGER NOT NULL DEFAULT 0,
    "candidateCount" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER,
    "errors" TEXT,

    CONSTRAINT "SyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SyncLog_source_jurisdiction_finishedAt_idx" ON "SyncLog"("source", "jurisdiction", "finishedAt");

-- CreateIndex
CREATE INDEX "SyncLog_finishedAt_idx" ON "SyncLog"("finishedAt");
