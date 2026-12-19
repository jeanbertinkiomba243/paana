-- CreateEnum
CREATE TYPE "GoogleUploadStatus" AS ENUM ('NONE', 'PENDING', 'SENT', 'FAILED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "googleAdsTries" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "googleAdsUpload" "GoogleUploadStatus" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "googleClientId" TEXT,
ADD COLUMN     "googleGclid" TEXT;

-- CreateTable
CREATE TABLE "GoogleConnection" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "googleUserId" TEXT NOT NULL,
    "googleEmail" TEXT NOT NULL,
    "refreshTokenEnc" TEXT NOT NULL,
    "grantedScopes" TEXT NOT NULL DEFAULT '',
    "ga4PropertyId" TEXT,
    "ga4PropertyName" TEXT,
    "ga4StreamId" TEXT,
    "ga4MeasurementId" TEXT,
    "ga4ApiSecretEnc" TEXT,
    "ga4ServerEnabled" BOOLEAN NOT NULL DEFAULT true,
    "adsCustomerId" TEXT,
    "adsCustomerName" TEXT,
    "adsLoginCustomerId" TEXT,
    "adsConversionAction" TEXT,
    "adsConversionName" TEXT,
    "adsSendTo" TEXT,
    "adsEnhancedEnabled" BOOLEAN NOT NULL DEFAULT true,
    "lastError" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoogleEventLog" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "eventName" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoogleEventLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "GoogleConnection_storeId_key" ON "GoogleConnection"("storeId");

-- CreateIndex
CREATE INDEX "GoogleEventLog_storeId_createdAt_idx" ON "GoogleEventLog"("storeId", "createdAt");

-- AddForeignKey
ALTER TABLE "GoogleConnection" ADD CONSTRAINT "GoogleConnection_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleEventLog" ADD CONSTRAINT "GoogleEventLog_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
