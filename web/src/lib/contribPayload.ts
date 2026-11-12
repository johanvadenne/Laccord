import { CONTRIB_KINDS, parseContribType, type ContribKind, type ContribRow } from "./contribOptions";

/**
 * Réponse JSON de `GET /sujets/<id>/ajouter` (boîte « Que voulez-vous ajouter ? »). Module SANS dépendance serveur : le navigateur en valide la
 * forme avant de s'en servir (une réponse 200 n'est pas forcément la nôtre : page HTML d'un proxy, objet d'erreur).
 */
export type ContribPayload =
  | {
      view: "contrib";
      sujetId: string;
      rows: ContribRow[];
      selected: ContribKind | null;
      anonymatMode: "NOMINATIF" | "MIXTE" | "ANONYME";
      members: Array<{ userId: string; name: string }>;
    }
  | { view: "refus"; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";

export function parseContribPayload(value: unknown): ContribPayload | null {
  if (!isRecord(value)) return null;
  if (value.view === "refus") return isString(value.message) ? { view: "refus", message: value.message } : null;
  if (value.view !== "contrib") return null;
  if (!isString(value.sujetId) || !Array.isArray(value.rows)) return null;
  const rows: ContribRow[] = [];
  for (const row of value.rows) {
    if (!isRecord(row) || !isString(row.label) || !isString(row.href)) return null;
    const key = CONTRIB_KINDS.find((kind) => kind === row.key);
    if (!key) return null;
    rows.push({ key, label: row.label, href: row.href });
  }
  const selected = value.selected === null ? null : parseContribType(isString(value.selected) ? value.selected : null);
  if (value.selected !== null && selected === null) return null;
  const mode = value.anonymatMode === "MIXTE" || value.anonymatMode === "ANONYME" || value.anonymatMode === "NOMINATIF" ? value.anonymatMode : null;
  if (!mode || !Array.isArray(value.members)) return null;
  const members: Array<{ userId: string; name: string }> = [];
  for (const member of value.members) {
    if (!isRecord(member) || !isString(member.userId) || !isString(member.name)) return null;
    members.push({ userId: member.userId, name: member.name });
  }
  return { view: "contrib", sujetId: value.sujetId, rows, selected, anonymatMode: mode, members };
}
