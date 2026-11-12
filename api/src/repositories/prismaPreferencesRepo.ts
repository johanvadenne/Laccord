import type { PrismaClient } from "@prisma/client";
import type { DiscoveryKey, DisplayPreferences, PreferencesRepository, StoredPreferences } from "../domain/preferencesService";

export function createPrismaPreferencesRepo(prisma: PrismaClient): PreferencesRepository {
  const pick = (r: { theme: string; palette: string; bullesNouveautes: boolean; bullesActions: boolean; decouverteVue: string[] }): StoredPreferences => ({
    theme: r.theme as StoredPreferences["theme"],
    palette: r.palette as StoredPreferences["palette"],
    bullesNouveautes: r.bullesNouveautes,
    bullesActions: r.bullesActions,
    decouverteVue: r.decouverteVue,
  });
  return {
    async find(userId) {
      const row = await prisma.userPreference.findUnique({ where: { userId } });
      return row ? pick(row) : null;
    },
    async upsertDisplay(userId, patch: Partial<DisplayPreferences>, now) {
      return pick(await prisma.userPreference.upsert({ where: { userId }, create: { userId, ...patch, createdAt: now, updatedAt: now }, update: { ...patch, updatedAt: now } }));
    },
    async markDiscoverySeen(userId, key: DiscoveryKey, now) {
      // Ajout atomique et idempotent : une seule instruction, la cle n'est jamais dupliquee meme en parallele.
      await prisma.$executeRaw`
        INSERT INTO "user_preferences" ("userId", "decouverteVue", "createdAt", "updatedAt")
        VALUES (${userId}, ARRAY[${key}]::TEXT[], ${now}::timestamptz AT TIME ZONE 'UTC', ${now}::timestamptz AT TIME ZONE 'UTC')
        ON CONFLICT ("userId") DO UPDATE SET
          "decouverteVue" = CASE WHEN ${key} = ANY("user_preferences"."decouverteVue") THEN "user_preferences"."decouverteVue" ELSE array_append("user_preferences"."decouverteVue", ${key}) END,
          "updatedAt" = EXCLUDED."updatedAt"`;
      return pick(await prisma.userPreference.findUniqueOrThrow({ where: { userId } }));
    },
    async resetDiscovery(userId, now) {
      return pick(await prisma.userPreference.upsert({ where: { userId }, create: { userId, createdAt: now, updatedAt: now }, update: { decouverteVue: [], updatedAt: now } }));
    },
  };
}
