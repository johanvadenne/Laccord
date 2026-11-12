import { fail, ok, type Result } from "./types";

/**
 * Preferences d'affichage (doc/parametres-utilisateur.md §5, interface-ecran-accueil.md §9) et explications deja vues (decouverte,
 * doc/fiche-membre-et-decouverte.md partie B). Memorisees cote serveur par personne : relues apres une reconnexion sur un autre appareil.
 */
export const THEMES = ["CLAIR", "SOMBRE", "AUTO"] as const;
export const PALETTES = ["DEFAUT", "PROTANOPIE", "DEUTERANOPIE", "TRITANOPIE", "CONTRASTE_ELEVE"] as const;
/** Explications « au bon moment » (B.4), chacune montree une seule fois (R-1720). */
export const DISCOVERY_KEYS = ["SUJET", "PARTICIPER", "VOTE", "PROJET", "POINT_ACCORD", "TACHE"] as const;
export type Theme = (typeof THEMES)[number];
export type Palette = (typeof PALETTES)[number];
export type DiscoveryKey = (typeof DISCOVERY_KEYS)[number];

export interface DisplayPreferences {
  theme: Theme;
  palette: Palette;
  bullesNouveautes: boolean;
  bullesActions: boolean;
}
export interface UserPreferences extends DisplayPreferences {
  decouverteVue: DiscoveryKey[];
}

export const DEFAULT_PREFERENCES: UserPreferences = { theme: "AUTO", palette: "DEFAUT", bullesNouveautes: true, bullesActions: true, decouverteVue: [] };

export interface StoredPreferences extends Omit<UserPreferences, "decouverteVue"> {
  decouverteVue: string[];
}

export interface PreferencesRepository {
  find(userId: string): Promise<StoredPreferences | null>;
  /** Cree la ligne si besoin puis applique le patch (une seule instruction, sans lire-puis-ecrire). */
  upsertDisplay(userId: string, patch: Partial<DisplayPreferences>, now: Date): Promise<StoredPreferences>;
  /** Ajoute la cle si elle n'y est pas (atomique, idempotent). */
  markDiscoverySeen(userId: string, key: DiscoveryKey, now: Date): Promise<StoredPreferences>;
  /** « Revoir la decouverte guidee » (R-1721) : vide la liste. */
  resetDiscovery(userId: string, now: Date): Promise<StoredPreferences>;
}

function normalize(row: StoredPreferences | null): UserPreferences {
  if (!row) return { ...DEFAULT_PREFERENCES, decouverteVue: [] };
  const known = new Set<string>(DISCOVERY_KEYS);
  return {
    theme: (THEMES as readonly string[]).includes(row.theme) ? row.theme : "AUTO",
    palette: (PALETTES as readonly string[]).includes(row.palette) ? row.palette : "DEFAUT",
    bullesNouveautes: row.bullesNouveautes,
    bullesActions: row.bullesActions,
    decouverteVue: row.decouverteVue.filter((k): k is DiscoveryKey => known.has(k)),
  };
}

export interface PreferencesService {
  get(userId: string): Promise<UserPreferences>;
  update(userId: string, patch: Partial<DisplayPreferences>, now: Date): Promise<Result<UserPreferences, "INVALID_INPUT">>;
  markSeen(userId: string, key: string, now: Date): Promise<Result<UserPreferences, "INVALID_INPUT">>;
  resetDiscovery(userId: string, now: Date): Promise<UserPreferences>;
}

export function createPreferencesService(deps: { repo: PreferencesRepository }): PreferencesService {
  const { repo } = deps;
  return {
    async get(userId) {
      return normalize(await repo.find(userId));
    },
    async update(userId, patch, now) {
      if (patch.theme !== undefined && !(THEMES as readonly string[]).includes(patch.theme)) return fail("INVALID_INPUT", "Thème inconnu.");
      if (patch.palette !== undefined && !(PALETTES as readonly string[]).includes(patch.palette)) return fail("INVALID_INPUT", "Palette inconnue.");
      const clean: Partial<DisplayPreferences> = {};
      if (patch.theme !== undefined) clean.theme = patch.theme;
      if (patch.palette !== undefined) clean.palette = patch.palette;
      if (patch.bullesNouveautes !== undefined) clean.bullesNouveautes = patch.bullesNouveautes === true;
      if (patch.bullesActions !== undefined) clean.bullesActions = patch.bullesActions === true;
      return ok(normalize(await repo.upsertDisplay(userId, clean, now)));
    },
    async markSeen(userId, key, now) {
      if (!(DISCOVERY_KEYS as readonly string[]).includes(key)) return fail("INVALID_INPUT", "Explication inconnue.");
      return ok(normalize(await repo.markDiscoverySeen(userId, key as DiscoveryKey, now)));
    },
    async resetDiscovery(userId, now) {
      return normalize(await repo.resetDiscovery(userId, now));
    },
  };
}
