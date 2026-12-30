-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "paidCents" BIGINT,
ADD COLUMN     "paidCurrency" TEXT;

-- AlterTable
ALTER TABLE "ExpenseSplit" ADD COLUMN     "paidCents" BIGINT;
