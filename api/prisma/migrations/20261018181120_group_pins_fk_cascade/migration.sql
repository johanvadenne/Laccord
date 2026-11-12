-- DropForeignKey
ALTER TABLE "group_pins" DROP CONSTRAINT "group_pins_groupId_fkey";

-- DropForeignKey
ALTER TABLE "group_pins" DROP CONSTRAINT "group_pins_userId_fkey";

-- AddForeignKey
ALTER TABLE "group_pins" ADD CONSTRAINT "group_pins_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_pins" ADD CONSTRAINT "group_pins_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "groups"("id") ON DELETE CASCADE ON UPDATE CASCADE;
