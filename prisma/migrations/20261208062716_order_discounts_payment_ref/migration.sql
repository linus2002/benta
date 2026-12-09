-- DropIndex
DROP INDEX "LedgerEntry_orderId_type_storeId_key";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "platformDiscount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "shippingDiscount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "providerPaymentId" TEXT;

-- CreateIndex
CREATE INDEX "LedgerEntry_orderId_idx" ON "LedgerEntry"("orderId");
