/**
 * Résultat d'une création (annonce, événement, sondage) : adresse de retour et champ fautif. Fonctions pures, partagées par les actions des
 * pages de repli (que la boîte « Ajouter » appelle aussi) et par les tests.
 */
export type CreationKind = "annonce" | "programmee" | "evenement" | "proposition" | "sondage";

/** Succès : retour sur l'onglet concerné du groupe, avec le message de succès (liste blanche `publie`) et la ligne à mettre en évidence. */
export function creationHref(groupId: string, kind: CreationKind, id: string): string {
  const base = `/groupes/${encodeURIComponent(groupId)}`;
  const tab = kind === "annonce" || kind === "programmee" ? "onglet=annonces" : kind === "sondage" ? "onglet=agenda&vue=sondages" : "onglet=agenda";
  return `${base}?${tab}&publie=${kind}&nouvelle=${encodeURIComponent(id)}`;
}

/** Champ désigné par un message d'erreur de validation (seul ce champ porte `aria-invalid`) ; `null` = erreur qui ne vise pas un champ. */
export function announcementErrorField(message: string): "titre" | "texte" | null {
  if (/^Le titre/.test(message)) return "titre";
  if (/^Le texte/.test(message)) return "texte";
  return null;
}

export function eventErrorField(message: string): "titre" | "startsDate" | "lieu" | null {
  if (/^Le titre/.test(message)) return "titre";
  if (/(date et l'heure de début|heure de début)/.test(message)) return "startsDate";
  if (/^Le lieu/.test(message)) return "lieu";
  return null;
}

export function pollErrorField(message: string): "question" | "option" | null {
  if (/^La question/.test(message)) return "question";
  if (/(Proposez au moins \d+ réponses|^Une réponse|^La réponse|Un sondage propose \d+ réponses)/.test(message)) return "option";
  return null;
}
