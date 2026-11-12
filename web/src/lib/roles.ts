/**
 * Rôles d'un groupe (doc/specification-fonctionnelle-v1.md §4.1 et §4.2) : libellés, phrases décrivant ce que chaque rôle permet, et
 * validation d'une valeur reçue d'un formulaire ou d'une adresse. Le rôle est toujours dit en TEXTE (jamais par la couleur seule).
 */
export type Role = "ADMINISTRATEUR" | "MODERATEUR" | "MEMBRE";

export const ROLES: readonly Role[] = ["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"];

export const ROLE_LABELS: Record<Role, string> = { ADMINISTRATEUR: "Administrateur", MODERATEUR: "Modérateur", MEMBRE: "Membre" };

/** Ce que permet chaque rôle (tiré du tableau des permissions du doc §4.2), en une phrase neutre. */
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
	ADMINISTRATEUR:
		"Gère le groupe : paramètres, invitations et adhésions, rôles, désignation des responsables, suspension et exclusion, clôture du débat et compte rendu.",
	MODERATEUR:
		"Anime et modère : créer, clore et rouvrir des projets, valider ou refuser des propositions, publier des annonces, créer des événements et des sondages, avertir et restreindre.",
	MEMBRE: "Participe : propose des sujets, débat, réagit, vote et aide.",
};

/** Ce que gagne ou perd la personne en prenant ce rôle (phrase de la page de confirmation). */
export const ROLE_CONSEQUENCES: Record<Role, string> = {
	ADMINISTRATEUR: "Cette personne pourra gérer les paramètres du groupe, les invitations, les adhésions et les rôles, y compris le vôtre.",
	MODERATEUR: "Cette personne pourra créer des projets, valider des propositions et modérer, mais ne pourra plus gérer les paramètres, les invitations ni les rôles.",
	MEMBRE: "Cette personne pourra participer aux débats et voter, mais ne pourra plus créer de projets, valider des propositions ni modérer.",
};

export function isRole(value: unknown): value is Role {
	return value === "ADMINISTRATEUR" || value === "MODERATEUR" || value === "MEMBRE";
}

/** Rôle à exposer dans un message (« modérateur » en minuscules, au milieu d'une phrase). */
export function roleInSentence(role: Role): string {
	return ROLE_LABELS[role].toLowerCase();
}
