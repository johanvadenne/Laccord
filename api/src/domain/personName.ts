import { hasLineBreak, hasNoVisibleChar, hasTab, hasUnsafeTextChars } from "./textSafety";

/**
 * Validation d'un nom de personne (nom principal du compte, nom choisi dans un groupe : R-1300 a R-1304).
 * Pur (aucune dependance Node) : partage par l'API et le web via le contrat.
 *
 * Refuse : texte vide ou sans caractere visible, caracteres de controle / NUL / bidi / invisibles, sauts de ligne, tabulation, adresse
 * e-mail ou lien (usurpation, hameconnage), et les libelles reserves par l'application ou ses roles (« Membre anonyme », « Un membre »,
 * « Ancien membre », « Administrateur », « Moderateur », « Laccord »...) qui permettraient de se faire passer pour le systeme ou de
 * contourner l'anonymat.
 */
export const PERSON_NAME_MAX = 80;
export const PERSON_NAME_MIN = 2;

const RESERVED = new Set([
  "membre anonyme",
  "un membre",
  "un membre du groupe",
  "ancien membre",
  "ancienne membre",
  "membre supprime",
  "compte supprime",
  "anonyme",
  "administrateur",
  "administratrice",
  "moderateur",
  "moderatrice",
  "laccord",
  "equipe laccord",
  "support",
  "support laccord",
  "systeme",
]);

/** Forme de comparaison : sans accents, sans casse, sans ponctuation ni espaces repetes, apostrophes ignorees (« L'accord » = « Laccord »). */
export function nameKey(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Homoglyphes courants (cyrillique et grec qui ressemblent a une lettre latine) ramenes a la lettre latine. Liste volontairement limitee aux
 * confusables ordinaires : elle suffit a empecher « Аlice » (А cyrillique) de se faire passer pour « Alice ».
 */
const CONFUSABLES: Record<string, string> = {
  а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", і: "i", ї: "i", ј: "j", ѕ: "s", ԁ: "d", ԛ: "q", ԝ: "w", һ: "h", ӏ: "l", ѵ: "v",
  α: "a", β: "b", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", γ: "y", μ: "u", η: "n", ω: "w",
  ı: "i", ɡ: "g", ǀ: "l", "0": "o", "1": "l",
};

/**
 * Cle d'USURPATION : NFKC (formes pleine largeur, ligatures), casse, accents, ponctuation et espaces ignores, homoglyphes ramenes au latin.
 * Deux noms de meme cle se confondent a l'ecran : le second est refuse (voir profileService).
 */
export function impersonationKey(value: string): string {
  const base = nameKey(value.normalize("NFKC"));
  let out = "";
  for (const ch of base) out += CONFUSABLES[ch] ?? ch;
  return out.replace(/\s+/g, "");
}

/** Mots d'autorite : un nom ne peut pas commencer par l'un d'eux (« Administrateur Dupont », « Modération », « Équipe Laccord »). */
const AUTHORITY_PREFIXES = ["administrat", "moderat", "equipe", "support", "laccord", "systeme", "officiel"];

/** Mots d'autorite entiers (n'importe ou dans le nom) : « Admin Alice », « Alice Modo ». Volontairement courts et sans prenom courant. */
const AUTHORITY_WORDS = new Set(["admin", "admins", "modo", "mod", "staff", "root", "webmaster", "sysadmin", "officiel", "officielle", "support", "laccord"]);
/** Racines d'autorite qui, en DEBUT de mot, suffisent (« Administrateur », « Moderation », « Equipe »). */
const AUTHORITY_ROOTS = ["administrat", "moderat", "equipe", "support", "laccord", "systeme"];

/** Substitutions « leet » courantes (0->o, 3->e, 4->a, 5->s, 7->t, @->a, $->s, !->i) ; le chiffre 1 vaut i OU l (deux lectures). */
function leetVariants(base: string): string[] {
  const mapped = base.replace(/0/g, "o").replace(/3/g, "e").replace(/4/g, "a").replace(/5/g, "s").replace(/7/g, "t").replace(/@/g, "a").replace(/[$]/g, "s").replace(/!/g, "i");
  return [mapped.replace(/1/g, "i"), mapped.replace(/1/g, "l")];
}

/**
 * Un MOT du nom (n'importe ou) est un mot d'autorite, apres homoglyphes et substitutions leet : « Alice Adm1n », « Admin Alice », « M0d3rateur ».
 * Aucun prenom ordinaire n'est concerne (« Marie Moderne » reste libre : « moderne » ne commence pas par « moderat »).
 */
export function containsAuthorityWord(value: string): boolean {
  let latin = "";
  for (const ch of value.normalize("NFKC").toLowerCase()) latin += CONFUSABLES[ch] && !/[01]/.test(ch) ? CONFUSABLES[ch] : ch;
  latin = latin.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/['’`´]/g, "");
  for (const variant of leetVariants(latin)) {
    // Mots separes par des espaces ; les separateurs INTERNES (« Ad-min », « A.d.m.i.n ») sont retires pour ne pas permettre de contourner.
    for (const raw of variant.split(/\s+/)) {
      const word = raw.replace(/[^a-z]/g, "");
      if (word.length > 0 && (AUTHORITY_WORDS.has(word) || AUTHORITY_ROOTS.some((r) => word.startsWith(r)))) return true;
    }
  }
  return false;
}

export function isReservedName(value: string): boolean {
  const compact = impersonationKey(value);
  if (containsAuthorityWord(value)) return true;
  if (AUTHORITY_PREFIXES.some((p) => compact.startsWith(p))) return true;
  if ([...RESERVED].some((r) => r.replace(/\s+/g, "") === compact)) return true;
  return isReservedNameLegacy(value);
}

function isReservedNameLegacy(value: string): boolean {
  const key = nameKey(value);
  if (RESERVED.has(key)) return true;
  // « Membre 3 » imite un pseudonyme de debat anonyme.
  return /^membre \d+$/.test(key);
}

/** `null` si le nom est acceptable, sinon le message (francais) a afficher. */
export function personNameProblem(value: string): string | null {
  if (hasNoVisibleChar(value)) return "Le nom ne peut pas être vide.";
  if ([...value.trim()].length < PERSON_NAME_MIN) return `Le nom doit contenir au moins ${PERSON_NAME_MIN} caractères.`;
  if (hasUnsafeTextChars(value) || hasLineBreak(value) || hasTab(value)) return "Le nom contient un caractère non autorisé (caractère invisible, de contrôle ou saut de ligne).";
  if (value.includes("@") || /(https?:\/\/|www\.)/i.test(value) || /\b[\w-]+\.(com|fr|net|org|io|eu|info)\b/i.test(value)) {
    return "Le nom ne peut pas être une adresse e-mail ou un lien.";
  }
  if (isReservedName(value)) return "Ce nom est réservé : choisissez un autre nom.";
  return null;
}
