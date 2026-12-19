-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "themeId" TEXT NOT NULL DEFAULT 'classique',
ADD COLUMN     "themeSettings" JSONB NOT NULL DEFAULT '{}';
