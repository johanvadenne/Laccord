import type { PrismaClient } from "@prisma/client";
import { createPrismaAuthRepo } from "../../src/repositories/prismaAuthRepo";
import { createPrismaEmailChangeRepo, createPrismaKnownDeviceRepo } from "../../src/repositories/prismaAccountRepos";

export function createPrismaAccountDeps(prisma: PrismaClient) {
  return { authRepo: createPrismaAuthRepo(prisma), emailRepo: createPrismaEmailChangeRepo(prisma), deviceRepo: createPrismaKnownDeviceRepo(prisma) };
}
