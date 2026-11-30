-- CreateTable
CREATE TABLE "BallotPick" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "raceId" TEXT NOT NULL,
    "candidateId" TEXT NOT NULL,
    "savedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BallotPick_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BallotPick_userId_idx" ON "BallotPick"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "BallotPick_userId_raceId_key" ON "BallotPick"("userId", "raceId");

-- AddForeignKey
ALTER TABLE "BallotPick" ADD CONSTRAINT "BallotPick_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BallotPick" ADD CONSTRAINT "BallotPick_raceId_fkey" FOREIGN KEY ("raceId") REFERENCES "Race"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BallotPick" ADD CONSTRAINT "BallotPick_candidateId_fkey" FOREIGN KEY ("candidateId") REFERENCES "Candidate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
