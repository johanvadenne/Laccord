-- CreateEnum
CREATE TYPE "ProjectStatus" AS ENUM ('EN_COURS', 'CLOS');

-- DropIndex
DROP INDEX "projects_groupId_idx";

-- AlterTable
ALTER TABLE "memberships" ADD COLUMN     "refusVuAt" TIMESTAMP(3),
ADD COLUMN     "refuseAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "closedAt" TIMESTAMP(3),
ADD COLUMN     "closedByUserId" TEXT,
ADD COLUMN     "status" "ProjectStatus" NOT NULL DEFAULT 'EN_COURS';

-- CreateTable
CREATE TABLE "group_pins" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_pins_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_pins_userId_position_idx" ON "group_pins"("userId", "position");

-- CreateIndex
CREATE INDEX "group_pins_groupId_idx" ON "group_pins"("groupId");

-- CreateIndex
CREATE UNIQUE INDEX "group_pins_userId_groupId_key" ON "group_pins"("userId", "groupId");

-- CreateIndex
CREATE INDEX "projects_groupId_status_idx" ON "projects"("groupId", "status");

-- CreateIndex
CREATE INDEX "responsables_userId_statut_idx" ON "responsables"("userId", "statut");

-- AddForeignKey
ALTER TABLE "group_pins" ADD CONSTRAINT "group_pins_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_pins" ADD CONSTRAINT "group_pins_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
