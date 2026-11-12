import type { HomeGroupResponse, ProjectResumeDto } from "@laccord/api/contract";

/** Accord français : zéro et un sont au singulier (« 0 sujet réalisé », « 1 sujet réalisé », « 2 sujets réalisés »). */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count < 2 ? singular : pluralForm}`;
}

/** Bulle d'action attendue côté client (carte projet) : mêmes libellés et même « 99+ » que l'accueil (R-231). */
export function actionIndicator(count: number): HomeGroupResponse["indicateur"] {
  if (count <= 0) return { type: "AUCUN", compte: 0, affichage: "", texte: "" };
  return {
    type: "ACTION",
    compte: count,
    affichage: count > 99 ? "99+" : String(count),
    texte: count === 1 ? "1 action attendue" : `${count} actions attendues`,
  };
}

/** Résumé d'une carte projet (R-325 : « 3 sujets validés, 1 refusé »). */
export function describeResume(resume: ProjectResumeDto, options: { closed?: boolean } = {}): string {
  const parts: string[] = [];
  // Dans un projet clos plus rien n'est « en cours » : les sujets restants sont figés, non terminés.
  if (resume.enCours > 0) {
    parts.push(options.closed ? plural(resume.enCours, "sujet non terminé", "sujets non terminés") : plural(resume.enCours, "sujet en cours", "sujets en cours"));
  }
  if (resume.valides > 0) parts.push(plural(resume.valides, "sujet validé", "sujets validés"));
  if (resume.refuses > 0) parts.push(plural(resume.refuses, "refusé", "refusés"));
  return parts.length > 0 ? parts.join(", ") : "Aucun sujet pour l'instant";
}

/** Comparaison de noms insensible à la casse et aux accents (filtre des projets clos, R-324). */
export function normalizeForSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("fr");
}

/**
 * Ligne d'action courte d'une carte projet (tranche 19) : « Vote à faire, se termine demain » au lieu de la phrase de l'API qui répète le
 * titre du sujet (« Vote : Fermer la rue…, se termine demain »). Une seule action : son mot et son échéance ; plusieurs : leur nombre.
 * Une phrase inconnue est gardée telle quelle (aucune information perdue).
 */
export function shortActionLine(line: string | null, actions: number): string | null {
  if (!line) return null;
  if (actions > 1) return `${actions} actions attendues`;
  const deadline = /,\s*((?:se termine|échéance|encore)[^,]*)$/.exec(line)?.[1] ?? null;
  const head = line.startsWith("Vote :")
    ? "Vote à faire"
    : line.startsWith("Votre avis :")
      ? "Votre avis est attendu"
      : line.startsWith("Vous êtes proposé comme responsable")
        ? "Une tâche à accepter"
        : line.startsWith("Annonce")
          ? "Une annonce à lire"
          : line.startsWith("Événement")
            ? "Un événement à répondre"
            : line.startsWith("Sondage")
              ? "Un sondage à répondre"
              : null;
  if (!head) return line;
  return deadline ? `${head}, ${deadline}` : head;
}
