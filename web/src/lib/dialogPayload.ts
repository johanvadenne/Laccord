import type { AnnouncementLevelDto } from "@laccord/api/contract";
import type { AddRow } from "./addOptions";
import type { AnnouncementFormValues } from "./announcementForm";
import type { EventFormValues } from "./eventForm";
import { isEventFormValues } from "./eventForm";
import type { PollFormValues } from "./pollForm";
import { isPollFormValues } from "./pollForm";

/**
 * Données de la boîte « Ajouter » / « Inviter » (réponse JSON de `GET /ajouter`). Module SANS dépendance serveur : le navigateur en
 * valide la forme (`parseDialogPayload`) avant de s'en servir, car une réponse 200 n'est pas forcément la nôtre (page HTML d'un proxy,
 * objet d'erreur).
 */
export interface SujetChoice {
  /** Projets ouverts proposés dans la liste (un seul quand le contexte désigne un projet : la boîte va droit au formulaire, comme la page). */
  projects: Array<{ id: string; name: string }>;
  /** Projet proposé d'office : celui du contexte, sinon celui qui a une action attendue, sinon le plus récent. */
  defaultProjectId: string;
  needsValidation: boolean;
  groupId: string;
}

/** Lien d'invitation ACTIF (jamais le journal d'usage : aucun détail sur les personnes). */
export interface InviteLink {
  id: string;
  url: string;
  expiresAt: string | null;
  createdAt: string | null;
}

type ProjectChoice = Array<{ id: string; name: string }>;

export type DialogPayload =
  | {
      view: "liste";
      rows: AddRow[];
      group: { id: string; name: string } | null;
      /** Données pour « Un sujet » sans nouvelle requête (boîte ouverte depuis un groupe ou un projet) ; `null` sans projet ouvert. */
      sujet: SujetChoice | null;
      /** Page de repli « Dans quel projet ? » : projets ouverts en liens (`?choisir=sujet`). */
      choose: Array<{ id: string; name: string }> | null;
    }
  | { view: "groupe" }
  | { view: "projet"; groupId: string; groupName: string }
  | { view: "sujet"; projectId: string; projectName: string; needsValidation: boolean; closed: boolean }
  | { view: "inviter"; groupId: string; groupName: string; invitations: InviteLink[]; listFailed: boolean }
  | {
      view: "annonce";
      groupId: string;
      groupName: string;
      initial: AnnouncementFormValues;
      projects: ProjectChoice;
      canUrgent: boolean;
      readDefaults: Record<AnnouncementLevelDto, boolean>;
    }
  | { view: "evenement"; groupId: string; groupName: string; mode: "publier" | "proposer"; initial: EventFormValues; projects: ProjectChoice }
  | { view: "sondage"; groupId: string; groupName: string; initial: PollFormValues; projects: ProjectChoice; defaultDays: number; anonMin: number }
  | { view: "refus"; message: string };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNamed = (value: unknown): value is { id: string; name: string } => isRecord(value) && isString(value.id) && isString(value.name);
const isRow = (value: unknown): value is AddRow => isRecord(value) && isString(value.key) && isString(value.label) && isString(value.href);
const isLink = (value: unknown): value is InviteLink =>
  isRecord(value) && isString(value.id) && isString(value.url) && (value.expiresAt === null || isString(value.expiresAt)) && (value.createdAt === null || value.createdAt === undefined || isString(value.createdAt));

const isProjects = (value: unknown): value is ProjectChoice => Array.isArray(value) && value.every(isNamed);

export function isAnnouncementFormValues(value: unknown): value is AnnouncementFormValues {
  if (!isRecord(value)) return false;
  return (
    isString(value.titre) &&
    isString(value.texte) &&
    (value.niveau === "INFORMATION" || value.niveau === "IMPORTANT" || value.niveau === "URGENT") &&
    isString(value.projectId) &&
    (value.publish === "now" || value.publish === "later") &&
    isString(value.publishAtLocal) &&
    (value.endMode === "date" || value.endMode === "none") &&
    isString(value.endsAtLocal) &&
    typeof value.readConfirmationRequired === "boolean"
  );
}

function isSujetChoice(value: unknown): value is SujetChoice {
  return (
    isRecord(value) &&
    Array.isArray(value.projects) &&
    value.projects.every(isNamed) &&
    isString(value.defaultProjectId) &&
    typeof value.needsValidation === "boolean" &&
    isString(value.groupId)
  );
}

/** Valide une réponse JSON ; `null` si elle n'a pas la forme d'une charge utile connue (jamais de cast aveugle). */
export function parseDialogPayload(value: unknown): DialogPayload | null {
  if (!isRecord(value)) return null;
  switch (value.view) {
    case "liste":
      if (!Array.isArray(value.rows) || !value.rows.every(isRow)) return null;
      if (value.group !== null && !isNamed(value.group)) return null;
      if (value.sujet !== null && !isSujetChoice(value.sujet)) return null;
      if (value.choose !== null && !(Array.isArray(value.choose) && value.choose.every(isNamed))) return null;
      return value as unknown as DialogPayload;
    case "groupe":
      return { view: "groupe" };
    case "projet":
      return isString(value.groupId) && isString(value.groupName) ? { view: "projet", groupId: value.groupId, groupName: value.groupName } : null;
    case "sujet":
      return isString(value.projectId) && isString(value.projectName) && typeof value.needsValidation === "boolean" && typeof value.closed === "boolean"
        ? { view: "sujet", projectId: value.projectId, projectName: value.projectName, needsValidation: value.needsValidation, closed: value.closed }
        : null;
    case "inviter":
      if (!isString(value.groupId) || !isString(value.groupName) || typeof value.listFailed !== "boolean") return null;
      if (!Array.isArray(value.invitations) || !value.invitations.every(isLink)) return null;
      return {
        view: "inviter",
        groupId: value.groupId,
        groupName: value.groupName,
        listFailed: value.listFailed,
        invitations: value.invitations.map((l) => ({ id: l.id, url: l.url, expiresAt: l.expiresAt, createdAt: l.createdAt ?? null })),
      };
    case "annonce": {
      const rd = value.readDefaults;
      if (!isString(value.groupId) || !isString(value.groupName) || !isAnnouncementFormValues(value.initial) || !isProjects(value.projects) || typeof value.canUrgent !== "boolean") return null;
      if (!isRecord(rd) || typeof rd.INFORMATION !== "boolean" || typeof rd.IMPORTANT !== "boolean" || typeof rd.URGENT !== "boolean") return null;
      return {
        view: "annonce",
        groupId: value.groupId,
        groupName: value.groupName,
        initial: value.initial,
        projects: value.projects,
        canUrgent: value.canUrgent,
        readDefaults: { INFORMATION: rd.INFORMATION, IMPORTANT: rd.IMPORTANT, URGENT: rd.URGENT },
      };
    }
    case "evenement":
      if (!isString(value.groupId) || !isString(value.groupName) || (value.mode !== "publier" && value.mode !== "proposer")) return null;
      if (!isEventFormValues(value.initial) || !isProjects(value.projects)) return null;
      return { view: "evenement", groupId: value.groupId, groupName: value.groupName, mode: value.mode, initial: value.initial, projects: value.projects };
    case "sondage":
      if (!isString(value.groupId) || !isString(value.groupName) || !isPollFormValues(value.initial) || !isProjects(value.projects)) return null;
      if (typeof value.defaultDays !== "number" || typeof value.anonMin !== "number") return null;
      return { view: "sondage", groupId: value.groupId, groupName: value.groupName, initial: value.initial, projects: value.projects, defaultDays: value.defaultDays, anonMin: value.anonMin };
    case "refus":
      return isString(value.message) ? { view: "refus", message: value.message } : null;
    default:
      return null;
  }
}
