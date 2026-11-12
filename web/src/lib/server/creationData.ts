import type { RequestEvent } from "@sveltejs/kit";
import type { AnnouncementLevelDto } from "@laccord/api/contract";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { toLocalInput } from "$lib/announcements";
import type { AnnouncementFormValues } from "$lib/announcementForm";
import { DEFAULT_PERSONNES_MAX, defaultStartLocal, type EventFormValues } from "$lib/eventForm";
import { defaultPollValues, type PollFormValues } from "$lib/pollForm";

/**
 * Données des formulaires de création (annonce, événement, sondage), lues UNE fois pour la page de repli (`nouvelle` / `nouveau`) ET pour
 * la boîte « Ajouter » : mêmes lectures d'API, mêmes valeurs par défaut (réglages réels du groupe), mêmes projets proposés. Aucune logique
 * de droit ici : l'appelant a déjà vérifié le rôle, et l'API refuse de toute façon une création sans droit.
 */
const DAY_MS = 86_400_000;

type OpenProject = { id: string; name: string };

async function openProjectsOf(event: RequestEvent, groupId: string): Promise<OpenProject[]> {
  const projects = await api.listProjects(event, groupId);
  return projects.filter((p) => p.status === "EN_COURS").map((p) => ({ id: p.id, name: p.name }));
}

/** Projet de contexte (`?projet=`) : seulement s'il est ouvert et du bon groupe ; sinon « tout le groupe ». */
const initialProjectOf = (projects: OpenProject[], wanted: string | null): string => (wanted && projects.some((p) => p.id === wanted) ? wanted : "");

export interface AnnouncementFormData {
  projects: OpenProject[];
  initial: AnnouncementFormValues;
  canUrgent: boolean;
  readDefaults: Record<AnnouncementLevelDto, boolean>;
}

export async function announcementFormData(event: RequestEvent, groupId: string, isAdmin: boolean, wantedProject: string | null): Promise<AnnouncementFormData> {
  const [settings, projects] = await Promise.all([api.getAnnouncementSettings(event, groupId), openProjectsOf(event, groupId)]);
  const now = new Date();
  // R-1030 : date de fin proposée par défaut (14 jours dans le groupe, réglable), modifiable ou supprimable.
  const initial: AnnouncementFormValues = {
    titre: "",
    texte: "",
    niveau: "INFORMATION",
    projectId: initialProjectOf(projects, wantedProject),
    publish: "now",
    publishAtLocal: toLocalInput(new Date(now.getTime() + DAY_MS)),
    endMode: "date",
    endsAtLocal: toLocalInput(new Date(now.getTime() + settings.dureeParDefautJours * DAY_MS)),
    readConfirmationRequired: settings.confirmationLectureParDefaut.INFORMATION,
  };
  return { projects, initial, canUrgent: isAdmin || settings.moderateursPeuventPublierUrgent, readDefaults: settings.confirmationLectureParDefaut };
}

export interface EventFormData {
  projects: OpenProject[];
  initial: EventFormValues;
}

export async function eventFormData(event: RequestEvent, groupId: string, wantedProject: string | null): Promise<EventFormData> {
  const projects = await openProjectsOf(event, groupId);
  // Proposition de départ : demain 18 h (jour civil et heure de Paris), modifiable.
  const initial: EventFormValues = {
    titre: "",
    categorie: "FETE",
    description: "",
    lieu: "",
    startsLocal: defaultStartLocal(new Date()),
    endsLocal: "",
    projectId: initialProjectOf(projects, wantedProject),
    inscriptionActive: true,
    placesMax: "",
    repondreAvantLocal: "",
    listeAttenteActive: false,
    visibilite: "LISTE",
    personnesMax: DEFAULT_PERSONNES_MAX,
  };
  return { projects, initial };
}

export interface PollFormData {
  projects: OpenProject[];
  initial: PollFormValues;
  defaultDays: number;
  anonMin: number;
}

export async function pollFormData(event: RequestEvent, groupId: string, wantedProject: string | null, type: string | null): Promise<PollFormData> {
  const [projects, settings] = await Promise.all([
    openProjectsOf(event, groupId),
    api.getPollSettings(event, groupId).catch((err: unknown) => {
      // La durée par défaut n'est qu'une indication : jamais bloquante.
      if (err instanceof ApiError) return { dureeParDefautJours: 3, seuilDebatPct: 60, seuilAnonymeMin: 5 };
      throw err;
    }),
  ]);
  const initial = defaultPollValues(type === "dates" ? "DATES" : "CHOIX");
  initial.projectId = initialProjectOf(projects, wantedProject);
  return { projects, initial, defaultDays: settings.dureeParDefautJours, anonMin: settings.seuilAnonymeMin };
}
