-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "mapQuery" TEXT;

-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "mapQuery" TEXT;
