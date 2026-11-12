/**
 * Postgres refuse le caractère NUL dans un texte (erreur 500 sinon) et un surrogate isolé n'est pas de l'UTF-8
 * valide ; les autres caractères de contrôle (cloche, échappement, NEL...) n'ont rien à faire dans un texte saisi et
 * brouillent l'affichage, les e-mails et les exports. Tout cela est refusé à l'entrée avec une 400 typée.
 * Seuls la tabulation, le saut de ligne et le retour chariot restent permis (textes de plusieurs lignes).
 */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;
/**
 * Caractères de format invisibles ou bidirectionnels : espaces de largeur nulle et marques directionnelles (U+200B-200F),
 * surcharges et isolats bidi (U+202A-202E, U+2066-2069), BOM (U+FEFF). Ils permettent de masquer ou d'inverser l'affichage
 * ("Trojan Source") et de créer des libellés vides en apparence. Limite assumée : U+200D (liant de séquences emoji) est refusé
 * aussi, une séquence emoji composée (famille, drapeau avec liant) s'affiche alors en emoji simples.
 */
const INVISIBLE_FORMAT_CHARS = new RegExp("[" + ["\u200b-\u200f","\u202a-\u202e","\u2066-\u2069","\ufeff"].join("") + "]");
export function hasUnsafeTextChars(value: string): boolean {
  return CONTROL_CHARS.test(value) || LONE_SURROGATE.test(value) || INVISIBLE_FORMAT_CHARS.test(value);
}

/** Aucun caractère VISIBLE : vide, espaces (dont insécables et Unicode) ou caractères invisibles seulement. */
export function hasNoVisibleChar(value: string): boolean {
  return /^[\p{Z}\p{Cc}\p{Cf}\s]*$/u.test(value);
}
/** Sauts de ligne (dont NEL et séparateurs Unicode) : interdits dans un titre (affichage, objet d'e-mail). */
const LINE_BREAKS = /[\x0d\x0a\u{85}\u{2028}\u{2029}]/u;
export function hasLineBreak(value: string): boolean {
  return LINE_BREAKS.test(value);
}
/** Texte d'une seule ligne (titre, lieu) : en plus, ni tabulation. */
export function hasTab(value: string): boolean {
  return value.includes("\t");
}

/**
 * Caractères qui CASSENT LE STOCKAGE (Postgres refuse U+0000 ; un substitut isole n'est pas de l'UTF-8 valide et fait échouer Prisma) :
 * sous-ensemble strict de `hasUnsafeTextChars`, appliqué par une garde GLOBALE sur tous les corps JSON (aucune route ne peut l'oublier).
 */
export function hasStorageUnsafeChars(value: string): boolean {
  return value.includes("\u0000") || LONE_SURROGATE.test(value);
}

/**
 * Nettoie un texte DÉJÀ stocké (scellement du vote final) au lieu de faire échouer tout le dépouillement : U+0000 et les caractères de
 * contrôle (hors tabulation et sauts de ligne) sont retirés, un substitut isolé devient U+FFFD.
 */
export function sanitizeForStorage(value: string): string {
  return value
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "");
}

/** Vrai si une chaîne, quelle que soit sa profondeur dans la valeur JSON (clés comprises), casse le stockage. */
export function jsonHasStorageUnsafeChars(value: unknown): boolean {
  if (typeof value === "string") return hasStorageUnsafeChars(value);
  if (Array.isArray(value)) return value.some(jsonHasStorageUnsafeChars);
  if (value !== null && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).some(([k, v]) => hasStorageUnsafeChars(k) || jsonHasStorageUnsafeChars(v));
  }
  return false;
}
