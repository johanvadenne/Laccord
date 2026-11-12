import type { SujetTab } from "./sujetTabs";

/**
 * Adresse d'une action de la page du sujet qui CONSERVE l'onglet (et la vue d'un camp) : sans cela, `action="?/avis"` retomberait sur
 * l'onglet par défaut après un envoi sans JavaScript.
 */
export function actionUrl(name: string, tab: SujetTab, voir: "pour" | "contre" | null = null): string {
  const query = new URLSearchParams({ onglet: tab });
  if (voir) query.set("voir", voir);
  return `?/${name}&${query.toString()}`;
}

const SUCCESS_MESSAGES: Array<[string, string | ((value: unknown) => string)]> = [
  ["validated", "La proposition est validée."],
  ["refused", "La proposition est refusée."],
  ["opened", "L'étape suivante est ouverte."],
  ["voted", "Votre réponse est enregistrée."],
  ["avisGiven", "Votre avis est enregistré."],
  ["reacted", "Votre réaction est enregistrée."],
  ["reported", "Signalement enregistré. Un modérateur va l'examiner."],
  ["replied", "Votre réponse est publiée."],
  ["edited", "Votre raison est modifiée."],
  ["withdrawn", "Votre raison est retirée."],
  ["precised", "Votre précision est publiée."],
  ["sujetAnonymatModeUpdated", "La confidentialité du sujet est mise à jour."],
  ["pointAccordValidated", "Le point d'accord est validé."],
  ["debatCloture", "Le débat est clos. Le compte rendu est prêt à relire."],
  ["responded", "Votre réponse est enregistrée."],
  ["raisonCreated", "Votre raison est publiée."],
  ["questionCreated", "Votre question est publiée."],
  ["problemeCreated", "Votre problème est publié."],
  ["choixCreated", "Votre choix est publié."],
  ["tacheCreated", "La tâche est créée."],
  ["designated", "Le responsable est désigné."],
  ["confirmed", "La fin du sujet est confirmée."],
];

/** Phrase de confirmation (`role="status"`) d'après le retour d'une action réussie ; `null` si ce n'est pas un succès connu. Ne répète jamais une valeur de vote. */
export function successNotice(form: unknown): string | null {
  if (typeof form !== "object" || form === null) return null;
  const record = form as Record<string, unknown>;
  if (typeof record.error === "string") return null;
  for (const [key, message] of SUCCESS_MESSAGES) {
    if (key in record) return typeof message === "string" ? message : message(record[key]);
  }
  return null;
}

/**
 * Confirmations des boutons à bascule (« D'accord », avis, vote d'intérêt) : annoncées par `role="status"` SANS prendre le focus (la personne garde
 * sa place dans la page). Les autres actions (valider, ouvrir le débat…) retirent le bouton cliqué : leur confirmation reçoit le focus.
 */
export function noticeKeepsFocus(form: unknown): boolean {
  if (typeof form !== "object" || form === null) return false;
  return "voted" in form || "avisGiven" in form || "reacted" in form;
}
