/**
 * Construction sûre des chemins d'API (SEC-1). Chaque valeur interpolée dans un
 * segment de chemin est encodée avec `encodeURIComponent` : un identifiant
 * hostile comme `../projects/x/close#` reste UN segment opaque (`..%2Fprojects...`)
 * et ne peut ni remonter dans l'arborescence ni tronquer l'URL (`#`, `?`).
 *
 * Usage : u`/groups/${groupId}/projects`.
 */
export function u(strings: TemplateStringsArray, ...values: Array<string | number>): string {
  let out = strings[0] ?? "";
  for (let i = 0; i < values.length; i += 1) {
    out += encodeURIComponent(String(values[i])) + (strings[i + 1] ?? "");
  }
  return out;
}

/** Ajoute une query string dont les valeurs sont encodées ; les paramètres `undefined`/vides sont omis. */
export function withQuery(path: string, params: Record<string, string | undefined | null>): string {
  const parts = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  return parts.length > 0 ? `${path}?${parts.join("&")}` : path;
}

/** Forme attendue d'un identifiant (cuid / uuid / jeton court) ; tout le reste est rejeté avant d'atteindre l'API. */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

export function isValidId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}
