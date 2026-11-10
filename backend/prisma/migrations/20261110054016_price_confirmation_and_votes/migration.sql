-- AlterTable
ALTER TABLE "Bid" ADD COLUMN     "priceConfirmedById" TEXT,
ADD COLUMN     "priceDisputedById" TEXT,
ADD COLUMN     "priceDisputedNgwee" BIGINT,
ADD COLUMN     "priceSetById" TEXT;

-- CreateTable
CREATE TABLE "RecommendationVote" (
    "tenderRef" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "bidId" TEXT NOT NULL,
    "justification" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecommendationVote_pkey" PRIMARY KEY ("tenderRef","userId")
);
