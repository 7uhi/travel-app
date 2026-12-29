-- AlterTable
ALTER TABLE "Trip" ADD COLUMN     "datesSetAt" TIMESTAMP(3),
ADD COLUMN     "destinationSetAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lastTripEmailOn" DATE,
ADD COLUMN     "tripEmailsOffAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "TripEmailItem" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "tripId" TEXT NOT NULL,

    CONSTRAINT "TripEmailItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TripEmailItem_tripId_idx" ON "TripEmailItem"("tripId");

-- CreateIndex
CREATE UNIQUE INDEX "TripEmailItem_userId_tripId_key_key" ON "TripEmailItem"("userId", "tripId", "key");

-- AddForeignKey
ALTER TABLE "TripEmailItem" ADD CONSTRAINT "TripEmailItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TripEmailItem" ADD CONSTRAINT "TripEmailItem_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

