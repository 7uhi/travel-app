-- CreateEnum
CREATE TYPE "NoticeChannel" AS ENUM ('EMAIL', 'PUSH');

-- DropIndex
DROP INDEX "TripEmailItem_userId_tripId_key_key";

-- AlterTable
ALTER TABLE "TripEmailItem" ADD COLUMN     "channel" "NoticeChannel" NOT NULL DEFAULT 'EMAIL';

-- CreateTable
CREATE TABLE "PushDevice" (
    "id" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,

    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PushDevice_endpoint_key" ON "PushDevice"("endpoint");

-- CreateIndex
CREATE INDEX "PushDevice_userId_idx" ON "PushDevice"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TripEmailItem_userId_tripId_channel_key_key" ON "TripEmailItem"("userId", "tripId", "channel", "key");

-- AddForeignKey
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

