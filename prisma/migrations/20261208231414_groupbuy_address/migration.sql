-- AlterTable
ALTER TABLE "GroupBuyParticipant" ADD COLUMN     "failureNote" TEXT,
ADD COLUMN     "shippingAddress" JSONB;
