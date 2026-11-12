import type { SujetResponse } from "@laccord/api/contract";
import { calendarDay } from "./dates";

type Status = SujetResponse["status"];

export interface SujetStep {
  /** Étape courante de la frise (1 à `total`), 0 pour un sujet refusé ou non retenu (pas de frise). */
  current: number;
  total: number;
  label: string;
}

export interface SujetOutcome {
  word: string;
  icon: string;
}

export interface SujetRow {
  id: string;
  title: string;
  status: Status;
  step: SujetStep;
  /** Temps restant selon l'étape (« encore 5 jours »), `null` s'il n'y a pas d'échéance. */
  info: string | null;
  /** Section « Terminés » : issue en toutes lettres + icône (jamais la couleur seule). */
  outcome?: SujetOutcome;
}

export interface SujetSection {
  key: "a-valider" | "vote-interet" | "debat" | "relecture" | "vote-final" | "realisation" | "termines";
  title: string;
  /** R-431 : « Terminés » est repliée par défaut. */
  collapsed: boolean;
  sujets: SujetRow[];
}

const TOTAL_STEPS = 6;

const SECTION_OF: Record<Status, SujetSection["key"]> = {
  EN_ATTENTE_VALIDATION: "a-valider",
  PROPOSE: "vote-interet",
  VOTE_INTERET: "vote-interet",
  DEBAT: "debat",
  RELECTURE: "relecture",
  VOTE_FINAL: "vote-final",
  VALIDE: "realisation",
  REALISATION: "realisation",
  TERMINE: "termines",
  PAS_RETENU: "termines",
  REFUSE: "termines",
  REFUSE_AU_VOTE: "termines",
};

const SECTION_TITLES: Record<SujetSection["key"], string> = {
  "a-valider": "En attente de validation",
  "vote-interet": "Faut-il en discuter ?",
  debat: "En débat",
  relecture: "En relecture",
  "vote-final": "En vote",
  realisation: "En réalisation",
  termines: "Terminés",
};

const SECTION_ORDER: SujetSection["key"][] = ["a-valider", "vote-interet", "debat", "relecture", "vote-final", "realisation", "termines"];

const STEPS: Record<Status, SujetStep> = {
  EN_ATTENTE_VALIDATION: { current: 1, total: TOTAL_STEPS, label: "À valider" },
  PROPOSE: { current: 1, total: TOTAL_STEPS, label: "Proposé" },
  VOTE_INTERET: { current: 2, total: TOTAL_STEPS, label: "Faut-il en discuter ?" },
  DEBAT: { current: 3, total: TOTAL_STEPS, label: "Débat" },
  RELECTURE: { current: 4, total: TOTAL_STEPS, label: "Relecture" },
  VOTE_FINAL: { current: 5, total: TOTAL_STEPS, label: "Vote" },
  VALIDE: { current: 6, total: TOTAL_STEPS, label: "Réalisation" },
  REALISATION: { current: 6, total: TOTAL_STEPS, label: "Réalisation" },
  TERMINE: { current: 6, total: TOTAL_STEPS, label: "Terminé" },
  PAS_RETENU: { current: 0, total: TOTAL_STEPS, label: "Non retenu" },
  REFUSE: { current: 0, total: TOTAL_STEPS, label: "Refusé" },
  REFUSE_AU_VOTE: { current: 0, total: TOTAL_STEPS, label: "Refusé au vote" },
};

const OUTCOMES: Partial<Record<Status, SujetOutcome>> = {
  TERMINE: { word: "Réalisé", icon: "✓" },
  PAS_RETENU: { word: "Non retenu", icon: "–" },
  REFUSE: { word: "Refusé", icon: "✕" },
  REFUSE_AU_VOTE: { word: "Refusé", icon: "✕" },
};

/** Étape de la frise d'un sujet (même correspondance que la page du projet : elle fait foi pour la page du sujet). */
export const sujetStep = (status: Status): SujetStep => STEPS[status];

export function deadlineOf(sujet: SujetResponse): string | null {
  switch (sujet.status) {
    case "VOTE_INTERET":
      return sujet.voteInteretDeadlineAt;
    case "DEBAT":
      return sujet.debatDeadlineAt;
    case "RELECTURE":
      return sujet.relectureDeadline;
    case "VOTE_FINAL":
      return sujet.voteFinalDeadline;
    default:
      return null;
  }
}

/** Temps restant : « se termine aujourd'hui / demain », « encore N jours », « échéance dépassée » ; `null` sans échéance. */
export function describeRemaining(deadlineIso: string | null, now: Date): string | null {
  if (!deadlineIso) return null;
  const deadline = new Date(deadlineIso);
  if (deadline.getTime() < now.getTime()) return "échéance dépassée";
  const days = calendarDay(deadline) - calendarDay(now);
  if (days <= 0) return "se termine aujourd'hui";
  if (days === 1) return "se termine demain";
  return `encore ${days} jours`;
}

/**
 * Sujets d'un projet regroupés par étape, dans l'ordre du cycle de vie
 * (fiche page projet, section 6). R-430 : une section vide n'existe pas ;
 * R-432 : dans chaque section, échéance la plus proche d'abord, puis activité
 * la plus récente.
 */
export function groupSujetsByStage(sujets: SujetResponse[], now: Date): SujetSection[] {
  const buckets = new Map<SujetSection["key"], Array<{ sujet: SujetResponse; deadline: number }>>();
  for (const sujet of sujets) {
    const key = SECTION_OF[sujet.status];
    const deadline = deadlineOf(sujet);
    const list = buckets.get(key) ?? [];
    list.push({ sujet, deadline: deadline ? new Date(deadline).getTime() : Number.POSITIVE_INFINITY });
    buckets.set(key, list);
  }

  const sections: SujetSection[] = [];
  for (const key of SECTION_ORDER) {
    const list = buckets.get(key);
    if (!list || list.length === 0) continue;
    list.sort((a, b) => {
      if (a.deadline !== b.deadline) return a.deadline < b.deadline ? -1 : 1;
      return new Date(b.sujet.createdAt).getTime() - new Date(a.sujet.createdAt).getTime();
    });
    sections.push({
      key,
      title: SECTION_TITLES[key],
      collapsed: key === "termines",
      sujets: list.map(({ sujet }) => ({
        id: sujet.id,
        title: sujet.title,
        status: sujet.status,
        step: STEPS[sujet.status],
        info: describeRemaining(deadlineOf(sujet), now),
        ...(OUTCOMES[sujet.status] ? { outcome: OUTCOMES[sujet.status] } : {}),
      })),
    });
  }
  return sections;
}

// ---------------------------------------------------------------------------
// Tranche 19 : page du projet allégée — trois groupes au plus (À décider, En débat, Terminés repliés).
// ---------------------------------------------------------------------------

export interface SujetGroup {
  key: "decider" | "cours" | "termines";
  title: string;
  /** « Terminés » est replié par défaut (avec son compteur). */
  collapsed: boolean;
  sujets: SujetRow[];
}

const GROUP_OF: Record<SujetSection["key"], SujetGroup["key"]> = {
  "a-valider": "decider",
  "vote-interet": "decider",
  "vote-final": "decider",
  debat: "cours",
  relecture: "cours",
  realisation: "cours",
  termines: "termines",
};

/**
 * Regroupe les sections par étape en trois groupes : à décider (validation, « faut-il en discuter ? », vote final), en débat (débat,
 * relecture, réalisation) et terminés. Le groupe du milieu s'appelle « En débat » tant qu'il ne contient que des sujets en débat ou en
 * relecture, « En cours » dès qu'il contient aussi une réalisation (le mot reste vrai). Dans chaque groupe, les sujets avec une action
 * attendue passent d'abord ; l'ordre des sections (échéance puis activité) est conservé ailleurs. Un groupe vide n'existe pas.
 */
export function regroupForProject(sections: SujetSection[], actionBySujet: Record<string, number>): SujetGroup[] {
  const buckets: Record<SujetGroup["key"], { rows: SujetRow[]; sectionKeys: Set<SujetSection["key"]> }> = {
    decider: { rows: [], sectionKeys: new Set() },
    cours: { rows: [], sectionKeys: new Set() },
    termines: { rows: [], sectionKeys: new Set() },
  };
  for (const section of sections) {
    const bucket = buckets[GROUP_OF[section.key]];
    bucket.rows.push(...section.sujets);
    bucket.sectionKeys.add(section.key);
  }
  const withAction = (rows: SujetRow[]) => [...rows.filter((r) => (actionBySujet[r.id] ?? 0) > 0), ...rows.filter((r) => (actionBySujet[r.id] ?? 0) === 0)];
  const middleOnlyDebate = [...buckets.cours.sectionKeys].every((k) => k === "debat" || k === "relecture");
  const result: SujetGroup[] = [];
  if (buckets.decider.rows.length > 0) result.push({ key: "decider", title: "À décider", collapsed: false, sujets: withAction(buckets.decider.rows) });
  if (buckets.cours.rows.length > 0) result.push({ key: "cours", title: middleOnlyDebate ? "En débat" : "En cours", collapsed: false, sujets: withAction(buckets.cours.rows) });
  if (buckets.termines.rows.length > 0) result.push({ key: "termines", title: "Terminés", collapsed: true, sujets: buckets.termines.rows });
  return result;
}

export type ChipIcon = "check" | "clock" | "alert" | "info" | "circle-check" | "minus" | "x";

/** Puce d'état d'un sujet : mot de `sujetLabels.ts` + icône (jamais la couleur seule). */
export function sujetChip(status: SujetResponse["status"], labels: Record<string, string>): { label: string; icon: ChipIcon; tone: "neutral" | "action" | "ok" | "warn" } {
  const label = labels[status] ?? status;
  switch (status) {
    case "EN_ATTENTE_VALIDATION":
      return { label, icon: "clock", tone: "warn" };
    case "VOTE_FINAL":
      return { label, icon: "alert", tone: "action" };
    case "VALIDE":
    case "REALISATION":
      return { label, icon: "check", tone: "ok" };
    case "TERMINE":
      return { label, icon: "circle-check", tone: "ok" };
    case "PAS_RETENU":
      return { label, icon: "minus", tone: "neutral" };
    case "REFUSE":
    case "REFUSE_AU_VOTE":
      return { label, icon: "x", tone: "neutral" };
    default:
      return { label, icon: "info", tone: "neutral" };
  }
}
