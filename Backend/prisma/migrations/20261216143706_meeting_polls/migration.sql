-- AlterTable
ALTER TABLE "MeetingNotification" ADD COLUMN     "pollId" TEXT,
ALTER COLUMN "meetingId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "MeetingPoll" (
    "id" TEXT NOT NULL,
    "teamId" TEXT,
    "organizerId" TEXT NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "payload" JSONB NOT NULL,
    "options" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMPTZ(3),
    "winningOption" INTEGER,

    CONSTRAINT "MeetingPoll_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingPollVoter" (
    "pollId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "choice" INTEGER,
    "votedAt" TIMESTAMPTZ(3),

    CONSTRAINT "MeetingPollVoter_pkey" PRIMARY KEY ("pollId","userId")
);

-- CreateIndex
CREATE INDEX "MeetingPoll_organizerId_idx" ON "MeetingPoll"("organizerId");

-- CreateIndex
CREATE INDEX "MeetingPollVoter_userId_idx" ON "MeetingPollVoter"("userId");

-- AddForeignKey
ALTER TABLE "MeetingNotification" ADD CONSTRAINT "MeetingNotification_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "MeetingPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingPoll" ADD CONSTRAINT "MeetingPoll_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingPoll" ADD CONSTRAINT "MeetingPoll_organizerId_fkey" FOREIGN KEY ("organizerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingPollVoter" ADD CONSTRAINT "MeetingPollVoter_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "MeetingPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingPollVoter" ADD CONSTRAINT "MeetingPollVoter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
