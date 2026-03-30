/*
  Warnings:

  - Added the required column `call_type` to the `Meeting` table without a default value. This is not possible if the table is not empty.
  - Added the required column `mentor_id` to the `Meeting` table without a default value. This is not possible if the table is not empty.
  - Added the required column `user_id` to the `Meeting` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "CallType" AS ENUM ('RESUME_REVAMP', 'JOB_MARKET_GUIDANCE', 'MOCK_INTERVIEW');

-- AlterTable
ALTER TABLE "Meeting" ADD COLUMN     "call_type" "CallType" NOT NULL,
ADD COLUMN     "mentor_id" TEXT NOT NULL,
ADD COLUMN     "user_id" TEXT NOT NULL;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "description" TEXT,
ADD COLUMN     "tags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "mentor_embeddings" (
    "id" TEXT NOT NULL,
    "mentor_id" TEXT NOT NULL,
    "embedding" vector(384) NOT NULL,
    "content" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mentor_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mentor_embeddings_mentor_id_key" ON "mentor_embeddings"("mentor_id");

-- CreateIndex
CREATE INDEX "availabilities_user_id_idx" ON "availabilities"("user_id");

-- CreateIndex
CREATE INDEX "availabilities_mentor_id_idx" ON "availabilities"("mentor_id");

-- CreateIndex
CREATE INDEX "availabilities_role_idx" ON "availabilities"("role");

-- CreateIndex
CREATE INDEX "availabilities_date_idx" ON "availabilities"("date");

-- CreateIndex
CREATE INDEX "availabilities_user_id_date_idx" ON "availabilities"("user_id", "date");

-- CreateIndex
CREATE INDEX "availabilities_mentor_id_date_idx" ON "availabilities"("mentor_id", "date");

-- CreateIndex
CREATE INDEX "availabilities_role_date_idx" ON "availabilities"("role", "date");

-- AddForeignKey
ALTER TABLE "mentor_embeddings" ADD CONSTRAINT "mentor_embeddings_mentor_id_fkey" FOREIGN KEY ("mentor_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Meeting" ADD CONSTRAINT "Meeting_mentor_id_fkey" FOREIGN KEY ("mentor_id") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
