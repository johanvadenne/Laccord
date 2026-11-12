/**
 * Formulaire d'annonce (création et modification) : lecture des champs, validation et corps de requête.
 * Aucune dépendance serveur : utilisable par les actions SvelteKit et par les tests.
 */
import type { AnnouncementLevelDto, CreateAnnouncementBody, UpdateAnnouncementBody } from "@laccord/api/contract";
import { ANNOUNCEMENT_TEXT_MAX, ANNOUNCEMENT_TITLE_MAX, hasLineBreak, hasUnsafeTextChars } from "@laccord/api/contract";
import { fromLocalInput, LEVEL_ORDER } from "./announcements";

export interface AnnouncementFormValues {
  titre: string;
  texte: string;
  niveau: AnnouncementLevelDto;
  /** Identifiant du projet, « » = tout le groupe. */
  projectId: string;
  publish: "now" | "later";
  publishAtLocal: string;
  endMode: "date" | "none";
  endsAtLocal: string;
  readConfirmationRequired: boolean;
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export function readFormValues(form: FormData): AnnouncementFormValues {
  const niveau = LEVEL_ORDER.find((level) => level === text(form, "niveau")) ?? "INFORMATION";
  return {
    titre: text(form, "titre"),
    texte: text(form, "texte"),
    niveau,
    projectId: text(form, "projectId"),
    publish: text(form, "publish") === "later" ? "later" : "now",
    publishAtLocal: text(form, "publishAtLocal"),
    endMode: text(form, "endMode") === "none" ? "none" : "date",
    endsAtLocal: text(form, "endsAtLocal"),
    readConfirmationRequired: form.get("readConfirmationRequired") === "on",
  };
}

type Built<T> = { ok: true; body: T } | { ok: false; error: string };

function validateText(values: AnnouncementFormValues): string | null {
  const titre = values.titre.trim();
  const texte = values.texte.trim();
  if (titre.length === 0) return "Le titre est obligatoire.";
  if (hasUnsafeTextChars(titre)) return "Le titre contient un caractère non autorisé.";
  if (hasLineBreak(titre)) return "Le titre doit tenir sur une seule ligne.";
  if (titre.length > ANNOUNCEMENT_TITLE_MAX) return `Le titre est limité à ${ANNOUNCEMENT_TITLE_MAX} caractères.`;
  if (texte.length === 0) return "Le texte est obligatoire.";
  if (hasUnsafeTextChars(texte)) return "Le texte contient un caractère non autorisé.";
  if (texte.length > ANNOUNCEMENT_TEXT_MAX) return `Le texte est limité à ${ANNOUNCEMENT_TEXT_MAX} caractères.`;
  return null;
}

/** Date de fin : `undefined` impossible ici, le formulaire propose toujours une date ou « sans date de fin ». */
function endsAtOf(values: AnnouncementFormValues): { ok: true; value: string | null } | { ok: false; error: string } {
  if (values.endMode === "none") return { ok: true, value: null };
  const iso = fromLocalInput(values.endsAtLocal);
  if (!iso) return { ok: false, error: "La date de fin est invalide. Choisissez une date et une heure, ou « Sans date de fin »." };
  return { ok: true, value: iso };
}

export function toCreateBody(values: AnnouncementFormValues, confirmeUrgent: boolean): Built<CreateAnnouncementBody> {
  const invalid = validateText(values);
  if (invalid) return { ok: false, error: invalid };
  const endsAt = endsAtOf(values);
  if (!endsAt.ok) return endsAt;

  let publishAt: string | undefined;
  if (values.publish === "later") {
    const iso = fromLocalInput(values.publishAtLocal);
    if (!iso) return { ok: false, error: "La date de publication est invalide. Choisissez une date et une heure." };
    publishAt = iso;
  }
  return {
    ok: true,
    body: {
      titre: values.titre.trim(),
      texte: values.texte.trim(),
      niveau: values.niveau,
      projectId: values.projectId === "" ? null : values.projectId,
      publishAt,
      endsAt: endsAt.value,
      readConfirmationRequired: values.readConfirmationRequired,
      confirmeUrgent: confirmeUrgent ? true : undefined,
    },
  };
}

export function toUpdateBody(
  values: AnnouncementFormValues,
  options: { reschedulable: boolean; confirmeUrgent: boolean },
): Built<UpdateAnnouncementBody> {
  const invalid = validateText(values);
  if (invalid) return { ok: false, error: invalid };
  const endsAt = endsAtOf(values);
  if (!endsAt.ok) return endsAt;

  let publishAt: string | undefined;
  if (options.reschedulable) {
    if (values.publish === "later") {
      const iso = fromLocalInput(values.publishAtLocal);
      if (!iso) return { ok: false, error: "La date de publication est invalide. Choisissez une date et une heure." };
      publishAt = iso;
    } else {
      // « Publier maintenant » : une publication dans le passé est ramenée à l'instant présent par l'API.
      publishAt = new Date(0).toISOString();
    }
  }
  return {
    ok: true,
    body: {
      titre: values.titre.trim(),
      texte: values.texte.trim(),
      niveau: values.niveau,
      projectId: values.projectId === "" ? null : values.projectId,
      publishAt,
      endsAt: endsAt.value,
      readConfirmationRequired: values.readConfirmationRequired,
      confirmeUrgent: options.confirmeUrgent ? true : undefined,
    },
  };
}
