-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "buyerId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Conversation_storeId_buyerId_key" ON "Conversation"("storeId", "buyerId");


-- Backfill: the buyer is the conversation member who is neither the store owner nor store staff.
UPDATE "Conversation" c SET "buyerId" = m."userId"
  FROM "ConversationMember" m, "Store" s
 WHERE m."conversationId" = c."id" AND s."id" = c."storeId" AND c."buyerId" IS NULL
   AND m."userId" <> s."ownerId"
   AND NOT EXISTS (SELECT 1 FROM "StoreStaff" st WHERE st."storeId" = s."id" AND st."userId" = m."userId");
