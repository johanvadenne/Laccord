/**
 * Affichage (thème, palette) : valeurs reconnues et attributs posés sur <html> dès le rendu serveur (aucun flash au chargement).
 * Les couleurs elles-mêmes vivent dans app.css (variables CSS) : ici, uniquement la correspondance valeur -> attribut.
 */
export const THEME_VALUES = ["CLAIR", "SOMBRE", "AUTO"] as const;
export const PALETTE_VALUES = ["DEFAUT", "PROTANOPIE", "DEUTERANOPIE", "TRITANOPIE", "CONTRASTE_ELEVE"] as const;
export type ThemeValue = (typeof THEME_VALUES)[number];
export type PaletteValue = (typeof PALETTE_VALUES)[number];

export const THEME_LABELS: Record<ThemeValue, string> = {
  AUTO: "Automatique (selon votre appareil)",
  CLAIR: "Clair",
  SOMBRE: "Sombre",
};

export const PALETTE_LABELS: Record<PaletteValue, string> = {
  DEFAUT: "Par défaut",
  PROTANOPIE: "Protanopie",
  DEUTERANOPIE: "Deutéranopie",
  TRITANOPIE: "Tritanopie",
  CONTRASTE_ELEVE: "Contraste élevé",
};

const THEME_ATTR: Record<ThemeValue, string> = { AUTO: "auto", CLAIR: "light", SOMBRE: "dark" };
const PALETTE_ATTR: Record<PaletteValue, string> = {
  DEFAUT: "default",
  PROTANOPIE: "protanopia",
  DEUTERANOPIE: "deuteranopia",
  TRITANOPIE: "tritanopia",
  CONTRASTE_ELEVE: "high-contrast",
};

export function isTheme(value: unknown): value is ThemeValue {
  return typeof value === "string" && (THEME_VALUES as readonly string[]).includes(value);
}
export function isPalette(value: unknown): value is PaletteValue {
  return typeof value === "string" && (PALETTE_VALUES as readonly string[]).includes(value);
}

/** Valeurs de data-theme / data-palette (liste fermée ; défaut si inconnu). */
export function displayDataset(prefs: { theme?: unknown; palette?: unknown } | null | undefined): { theme: string; palette: string } {
  return { theme: THEME_ATTR[isTheme(prefs?.theme) ? prefs.theme : "AUTO"], palette: PALETTE_ATTR[isPalette(prefs?.palette) ? prefs.palette : "DEFAUT"] };
}

/** Attributs HTML (avec espace initial) ; toute valeur inconnue retombe sur le défaut. Les valeurs viennent d'une liste fermée : aucune injection possible. */
export function displayAttributes(prefs: { theme?: unknown; palette?: unknown } | null | undefined): string {
  const d = displayDataset(prefs);
  return ` data-theme="${d.theme}" data-palette="${d.palette}"`;
}
