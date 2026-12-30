-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "cost" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "bookingId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Expense_bookingId_key" ON "Expense"("bookingId");

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE SET NULL ON UPDATE CASCADE;
