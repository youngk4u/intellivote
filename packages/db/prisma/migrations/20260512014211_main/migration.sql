-- AlterTable
ALTER TABLE "Candidate" ADD COLUMN     "birthYear" INTEGER,
ADD COLUMN     "currentTitle" TEXT,
ADD COLUMN     "education" TEXT,
ADD COLUMN     "endorsements" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "hometown" TEXT,
ADD COLUMN     "keyIssues" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "longBio" TEXT,
ADD COLUMN     "priorOffices" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "religion" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "selfDescription" TEXT,
ADD COLUMN     "zipCode" TEXT;
