-- CreateEnum
CREATE TYPE "MediaKind" AS ENUM ('YOUTUBE', 'VIMEO', 'VIDEO', 'AUDIO', 'IMAGE', 'LINK');

-- AlterTable
ALTER TABLE "ProConSubmission" ADD COLUMN     "mediaKind" "MediaKind",
ADD COLUMN     "mediaUrl" TEXT;
