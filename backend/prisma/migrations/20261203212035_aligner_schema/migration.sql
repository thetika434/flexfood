/*
  Warnings:

  - The primary key for the `transactions` table will be changed. If it partially fails, the table could be left without primary key constraint.

*/
-- AlterTable
ALTER TABLE "etudiants" ADD COLUMN IF NOT EXISTS "role" VARCHAR(20) NOT NULL DEFAULT 'etudiant';

-- AlterTable
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_pkey",
ALTER COLUMN "id" SET DATA TYPE VARCHAR(36),
ALTER COLUMN "service" SET DATA TYPE VARCHAR(20),
ADD CONSTRAINT "transactions_pkey" PRIMARY KEY ("id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "transactions_etudiant_id_date_heure_idx" ON "transactions"("etudiant_id", "date_heure");
