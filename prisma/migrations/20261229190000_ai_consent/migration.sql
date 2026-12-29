-- AlterTable
ALTER TABLE "TripMember" ADD COLUMN     "aiAgreedAt" TIMESTAMP(3),
ADD COLUMN     "aiAgreementVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "TripAiSetting" ADD COLUMN     "consentVersion" INTEGER NOT NULL DEFAULT 0;
