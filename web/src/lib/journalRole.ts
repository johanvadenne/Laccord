import { ROLE_LABELS, isRole, roleInSentence, type Role } from "$lib/roles";

/**
 * Phrase du journal de modération pour une entrée `ROLE_MODIFIE` (tranche 17) : « Marie a nommé Paul modérateur ».
 * Les noms viennent de la liste des membres du groupe (nom choisi dans le groupe d'abord, jamais un nom principal ni une adresse) ;
 * une valeur absente ou inattendue ne fait jamais échouer l'affichage.
 */
const RANK: Record<Role, number> = { MEMBRE: 0, MODERATEUR: 1, ADMINISTRATEUR: 2 };

export function describeRoleEntry(authorName: string, targetName: string, resume: Record<string, unknown>): string {
	const avant = isRole(resume.avant) ? resume.avant : null;
	const apres = isRole(resume.apres) ? resume.apres : null;
	if (resume.transfert === true && apres === "ADMINISTRATEUR") {
		const auteurApres = isRole(resume.auteurApres) ? resume.auteurApres : null;
		return `${authorName} a transféré l'administration à ${targetName}${auteurApres ? ` et a pris le rôle ${ROLE_LABELS[auteurApres]}` : ""}.`;
	}
	if (!apres) return `Le rôle de ${targetName} a été modifié par ${authorName}.`;
	if (!avant || RANK[apres] > RANK[avant]) return `${authorName} a nommé ${targetName} ${roleInSentence(apres)}.`;
	return `${authorName} a changé le rôle de ${targetName} : ${ROLE_LABELS[avant]} → ${ROLE_LABELS[apres]}.`;
}
