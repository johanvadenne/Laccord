import type { SujetResponse } from "@laccord/api/contract";

/**
 * Onglets de la page d'un sujet (tranche 20). Logique PURE : l'onglet est toujours choisi côté serveur (`?onglet=`, liste blanche), jamais
 * lu dans le navigateur. Une valeur inconnue, un onglet absent à ce statut ou une tentative d'élévation retombent sur l'onglet par défaut.
 */
export type SujetStatus = SujetResponse["status"];
export type SujetTab = "resume" | "debat" | "questions" | "problemes" | "choix" | "taches";

export const TAB_LABELS: Record<SujetTab, string> = {
  resume: "Résumé",
  debat: "Débat",
  questions: "Questions",
  problemes: "Problèmes",
  choix: "Choix",
  taches: "Tâches",
};

/** Onglets affichés à un statut (H11 : les lectures de l'API existent à tous les statuts, le débat reste donc consultable). */
export function tabsFor(status: SujetStatus): SujetTab[] {
  switch (status) {
    case "DEBAT":
      return ["resume", "debat", "questions", "problemes", "choix"];
    case "RELECTURE":
    case "VOTE_FINAL":
    case "REFUSE_AU_VOTE":
      return ["resume", "debat"];
    case "VALIDE":
    case "REALISATION":
    case "TERMINE":
      return ["resume", "taches", "debat"];
    default:
      // En attente, proposé, faut-il en discuter ?, pas retenu, refusé : le Résumé seul (pas de barre à un seul onglet).
      return ["resume"];
  }
}

export function defaultTab(status: SujetStatus): SujetTab {
  if (status === "DEBAT") return "debat";
  if (status === "REALISATION") return "taches";
  return "resume";
}

/** `?onglet=` validé. `?voir=pour|contre` ouvre l'onglet Débat (ancien lien conservé) quand il est affiché à ce statut. */
export function parseSujetTab(raw: string | null, status: SujetStatus, voir: string | null = null): SujetTab {
  const allowed = tabsFor(status);
  if (raw) {
    const hit = (Object.keys(TAB_LABELS) as SujetTab[]).find((key) => key === raw);
    if (hit && allowed.includes(hit)) return hit;
  } else if ((voir === "pour" || voir === "contre") && allowed.includes("debat")) {
    return "debat";
  }
  return defaultTab(status);
}

export function parseVoir(raw: string | null): "pour" | "contre" | null {
  return raw === "pour" || raw === "contre" ? raw : null;
}

/** Adresse d'un onglet. L'onglet par défaut garde tout de même `?onglet=` : le lien reste stable quand le statut change. */
export function sujetTabHref(sujetId: string, tab: SujetTab, extra: Record<string, string | undefined> = {}): string {
  const query = new URLSearchParams({ onglet: tab });
  for (const [key, value] of Object.entries(extra)) if (value) query.set(key, value);
  return `/sujets/${encodeURIComponent(sujetId)}?${query.toString()}`;
}

/** Nom accessible d'un onglet avec son compteur : « Débat 9 contributions », « Questions 2 ». Il COMMENCE par le texte visible (« Débat 9 », WCAG 2.5.3). */
export function tabAccessibleName(tab: SujetTab, count: number | null): string {
  const label = TAB_LABELS[tab];
  if (count === null) return label;
  if (tab === "debat") return `${label} ${count} contribution${count < 2 ? "" : "s"}`;
  return `${label} ${count}`;
}
