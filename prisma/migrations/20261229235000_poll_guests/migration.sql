-- AlterTable
ALTER TABLE "TripPoll" ADD COLUMN     "shareToken" TEXT;

-- CreateTable
CREATE TABLE "PollGuest" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "pollId" TEXT NOT NULL,

    CONSTRAINT "PollGuest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PollGuestVote" (
    "optionId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,

    CONSTRAINT "PollGuestVote_pkey" PRIMARY KEY ("optionId","guestId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PollGuest_pollId_keyHash_key" ON "PollGuest"("pollId", "keyHash");

-- CreateIndex
CREATE INDEX "PollGuestVote_guestId_idx" ON "PollGuestVote"("guestId");

-- CreateIndex
CREATE UNIQUE INDEX "TripPoll_shareToken_key" ON "TripPoll"("shareToken");

-- AddForeignKey
ALTER TABLE "PollGuest" ADD CONSTRAINT "PollGuest_pollId_fkey" FOREIGN KEY ("pollId") REFERENCES "TripPoll"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollGuestVote" ADD CONSTRAINT "PollGuestVote_optionId_fkey" FOREIGN KEY ("optionId") REFERENCES "PollOption"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PollGuestVote" ADD CONSTRAINT "PollGuestVote_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "PollGuest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

