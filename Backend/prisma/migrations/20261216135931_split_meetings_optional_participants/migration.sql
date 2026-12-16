-- AlterTable
ALTER TABLE "Meeting" ADD COLUMN     "partCount" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "partNumber" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "seriesId" TEXT;

-- AlterTable
ALTER TABLE "MeetingParticipant" ADD COLUMN     "optional" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Meeting_seriesId_idx" ON "Meeting"("seriesId");
