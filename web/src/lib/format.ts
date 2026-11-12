/**
 * Aides d'affichage partagées (avatar à initiales, couleur d'initiale d'un
 * groupe, contrastes). Aucune dépendance serveur : utilisable côté client.
 */

/** Initiales du profil (R-200 : « sans photo, ses initiales sont affichées dans un cercle »). */
export function initialsOf(name: string | null | undefined, email: string | null | undefined): string {
  const source = (name ?? "").trim() || (email ?? "").trim();
  if (!source) return "?";
  const words = source.split(/\s+/).filter(Boolean);
  const first = firstLetter(words[0] ?? "");
  const last = words.length > 1 ? firstLetter(words[words.length - 1] ?? "") : "";
  return `${first}${last}`.toLocaleUpperCase("fr") || "?";
}

function firstLetter(word: string): string {
  const match = word.match(/[\p{L}\p{N}]/u);
  return match ? match[0] : "";
}

/** Initiale du bloc d'un groupe (« initiale sur une couleur de fond si aucun logo », fiche accueil, section 3). */
export function groupInitial(name: string): string {
  const letter = firstLetter(name.trim());
  return letter ? letter.toLocaleUpperCase("fr") : "?";
}

/**
 * Couleurs de fond des initiales de groupe : toutes portent du texte blanc à
 * 4,5:1 au moins (RGAA 3.2 — vérifié par tests/format.test.ts).
 */
export const GROUP_COLORS = [
  "#0F5E63", // bleu-vert profond (primaire de la charte)
  "#1D4ED8", // bleu
  "#6B21A8", // violet
  "#9A3412", // terre cuite
  "#166534", // vert forêt
  "#A21CAF", // prune
  "#475569", // ardoise
  "#854D0E", // brun
] as const;

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Couleur stable pour un groupe (même identifiant -> même couleur, d'un écran et d'une session à l'autre). */
export function groupColor(key: string): string {
  return GROUP_COLORS[hash(key) % GROUP_COLORS.length] ?? GROUP_COLORS[0];
}

/** Couleurs de sens de la charte (B.2) pour les indicateurs de l'accueil — toujours doublées d'une forme et d'un texte. */
export const INDICATOR_COLORS = {
  action: "#C2410C",
  nouveaute: "#1D4ED8",
} as const;

function channel(value: number): number {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Rapport de contraste WCAG 2.x entre deux couleurs `#rrggbb`. */
export function contrastRatio(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}
