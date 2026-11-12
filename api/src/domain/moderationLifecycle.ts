/**
 * Logique pure de la tranche 5 — Modération et anonymat (gan-harness/spec.md).
 *
 * Volontairement sans Prisma ni horloge système, pour être testée
 * unitairement avec une échéance injectée — même mécanique que
 * `sujetLifecycle.ts`/`questionLifecycle.ts` des tranches précédentes.
 */
import type { AnonymatMode, SanctionNiveau, SujetStatus } from "./types";

const DAY_MS = 24 * 60 * 60 * 1000;

/** R-131/§4.2 : durées valides pour une Suspension. */
export const VALID_SUSPENSION_DUREE_JOURS = [1, 7, 30] as const;

/** R-696 : statuts du sujet où le mode d'anonymat est encore modifiable par un administrateur. */
export const ANONYMAT_MODE_EDITABLE_STATUSES: SujetStatus[] = ["EN_ATTENTE_VALIDATION", "PROPOSE"];

/** `Group.anonymatMode` est le mode par défaut, hérité tant qu'un sujet n'a pas son propre mode explicite. */
export function effectiveAnonymatMode(sujetMode: AnonymatMode | null, groupMode: AnonymatMode): AnonymatMode {
  return sujetMode ?? groupMode;
}

/**
 * R-120 : résout si une contribution doit être publiée anonymement, à partir
 * du choix de l'auteur et du mode effectif du sujet — `NOMINATIF` ignore le
 * choix (toujours nominatif), `ANONYME` l'ignore aussi (toujours anonyme),
 * seul `MIXTE` le respecte.
 */
export function resolveEstAnonyme(mode: AnonymatMode, requestedAnonyme: boolean): boolean {
  if (mode === "NOMINATIF") return false;
  if (mode === "ANONYME") return true;
  return requestedAnonyme;
}

/** R-696 : le mode d'anonymat d'un sujet n'est modifiable que tant qu'il n'est pas encore ouvert au débat. */
export function canEditSujetAnonymatMode(status: SujetStatus): boolean {
  return ANONYMAT_MODE_EDITABLE_STATUSES.includes(status);
}

/** Échéance d'une Restriction ou d'une Suspension ; null pour un Avertissement ou une Exclusion (permanents dans leurs effets). */
export function computeSanctionExpireAt(now: Date, niveau: SanctionNiveau, dureeJours: number | null): Date | null {
  if ((niveau === "RESTRICTION" || niveau === "SUSPENSION") && dureeJours) {
    return new Date(now.getTime() + dureeJours * DAY_MS);
  }
  return null;
}

export function isSanctionActive(expireAt: Date | null, now: Date): boolean {
  return expireAt !== null && expireAt.getTime() > now.getTime();
}

export type SanctionValidationError =
  | "RESTRICTION_REQUIRES_SUJET_AND_DUREE"
  | "SUSPENSION_INVALID_DUREE"
  | "AVERTISSEMENT_EXCLUSION_NO_DUREE";

/** R-131/§4.2 : contraintes de forme propres à chaque niveau de sanction. */
export function validateSanctionShape(input: {
  niveau: SanctionNiveau;
  dureeJours: number | null;
  sujetId: string | null;
}): SanctionValidationError | null {
  const { niveau, dureeJours, sujetId } = input;
  if (niveau === "RESTRICTION") {
    if (!sujetId || !dureeJours || dureeJours <= 0) return "RESTRICTION_REQUIRES_SUJET_AND_DUREE";
    return null;
  }
  if (niveau === "SUSPENSION") {
    if (!dureeJours || !(VALID_SUSPENSION_DUREE_JOURS as readonly number[]).includes(dureeJours)) {
      return "SUSPENSION_INVALID_DUREE";
    }
    return null;
  }
  // AVERTISSEMENT / EXCLUSION : ni durée ni sujet (portée Restriction uniquement).
  if (dureeJours !== null || sujetId !== null) return "AVERTISSEMENT_EXCLUSION_NO_DUREE";
  return null;
}
