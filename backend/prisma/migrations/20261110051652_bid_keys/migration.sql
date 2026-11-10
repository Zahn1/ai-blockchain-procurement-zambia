-- CreateTable
CREATE TABLE "BidKey" (
    "bidId" TEXT NOT NULL,
    "wrappedKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BidKey_pkey" PRIMARY KEY ("bidId")
);
