import type { SujetResponse } from "@laccord/api/contract";
import { deadlineOf, describeRemaining, sujetStep } from "./projectSections";

/** Mot d'état de l'étape (mots de `sujetLabels.ts`, raccourcis quand l'original est une phrase). */
const STEP_WORD: Record<SujetResponse["status"], string> = {
  EN_ATTENTE_VALIDATION: "En attente de validation",
  PROPOSE: "Proposé",
  VOTE_INTERET: "Faut-il en discuter ?",
  DEBAT: "Débat",
  RELECTURE: "Relecture",
  VOTE_FINAL: "Vote final",
  VALIDE: "Validé",
  REFUSE_AU_VOTE: "Refusé au vote",
  REALISATION: "Réalisation",
  TERMINE: "Terminé",
  PAS_RETENU: "Pas retenu",
  REFUSE: "Refusé",
};

export const stepWord = (status: SujetResponse["status"]): string => STEP_WORD[status];

/**
 * Ligne d'étape : « Étape 3 sur 6 · Débat · encore 5 jours » (la correspondance des étapes est celle de la frise de la page du projet, qui fait
 * foi). Sans numéro (pas retenu, refusé, refusé au vote) : le statut seul. L'échéance n'est écrite que si le sujet en porte une, jamais inventée.
 */
export function stepLine(sujet: SujetResponse, now: Date): string {
  const step = sujetStep(sujet.status);
  const parts: string[] = [];
  if (step.current > 0) parts.push(`Étape ${step.current} sur ${step.total}`);
  parts.push(STEP_WORD[sujet.status]);
  const remaining = describeRemaining(deadlineOf(sujet), now);
  if (remaining) parts.push(remaining);
  return parts.join(" · ");
}

/** « Lire la suite » (H13) : au premier mot entier après `max` caractères ; le reste n'est PAS dupliqué (un lecteur d'écran lit le texte une fois). */
export function splitDescription(text: string, max = 280): { head: string; rest: string } {
  if (text.length <= max) return { head: text, rest: "" };
  const space = text.indexOf(" ", max);
  if (space === -1) return { head: text, rest: "" };
  return { head: text.slice(0, space), rest: text.slice(space) };
}

/** Libellé de l'auteur d'une raison : l'API a déjà rédigé `displayAuthorUserId` / `pseudonymeNumero` (jamais le nom réel d'un auteur anonyme). */
export function argumentAuthorLabel(
  arg: { isOwnContribution: boolean; estAnonyme: boolean; pseudonymeNumero: number | null; displayAuthorUserId: string | null },
  names: ReadonlyMap<string, string | null>,
): string {
  if (arg.isOwnContribution) {
    return arg.estAnonyme && arg.pseudonymeNumero !== null ? `Vous (Membre ${arg.pseudonymeNumero})` : "Vous";
  }
  if (arg.displayAuthorUserId) return names.get(arg.displayAuthorUserId) ?? "Un membre du groupe";
  return arg.pseudonymeNumero !== null ? `Membre ${arg.pseudonymeNumero}` : "Membre anonyme";
}

/** Auteur d'une réponse ou d'un membre simple : `null` quand l'anonymat l'impose. */
export function memberLabel(userId: string | null, me: string, names: ReadonlyMap<string, string | null>): string {
  if (userId === null) return "Membre anonyme";
  if (userId === me) return "Vous";
  return names.get(userId) ?? "Un membre du groupe";
}

/** Aide « ? » de l'étape (40 mots au plus, sans jargon) : le texte long vit ici, pas dans la page. */
const STEP_HELP: Record<SujetResponse["status"], string> = {
  EN_ATTENTE_VALIDATION: "Une proposition est d'abord examinée par un administrateur ou un modérateur. Une fois validée, elle devient visible de tout le groupe.",
  PROPOSE: "Le sujet est validé. L'administrateur peut ouvrir le débat tout de suite, ou demander d'abord au groupe s'il faut en discuter.",
  VOTE_INTERET: "Chaque membre répond Oui ou Non. Personne ne voit la réponse des autres. Si assez de membres veulent en discuter, le débat s'ouvre.",
  DEBAT: "Donnez votre avis, puis ajoutez une raison pour ou contre, une question, un problème ou un choix. Vous pouvez changer d'avis tant que le débat est ouvert.",
  RELECTURE: "Le compte rendu résume le débat. L'administrateur le relit puis l'approuve, ce qui ouvre le vote final.",
  VOTE_FINAL: "Chaque membre vote Pour, Contre ou Abstention. Le vote est secret et peut être modifié jusqu'à la clôture. Le résultat compte si assez de membres votent.",
  VALIDE: "Le groupe a décidé. Un responsable organise le travail en tâches et chacun peut proposer son aide.",
  REALISATION: "Un responsable organise le travail en tâches. Chacun peut proposer son aide. Le sujet se termine quand toutes les tâches sont faites.",
  TERMINE: "Le travail est fait. Le sujet reste consultable, avec son débat et ses tâches.",
  PAS_RETENU: "Le groupe a jugé qu'il ne fallait pas en discuter pour le moment. Le sujet pourra être proposé de nouveau plus tard.",
  REFUSE: "La proposition n'a pas été retenue par l'administration. Le motif est indiqué dans le résumé.",
  REFUSE_AU_VOTE: "Le vote final n'a pas validé ce sujet. Le résultat du vote reste consultable.",
};

export const stepHelp = (status: SujetResponse["status"]): string => STEP_HELP[status];

const CLOCK = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", minute: "2-digit", hourCycle: "h23" });
const DAY = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long" });

/** « 18 h » ou « 18 h 30 » (heure de Paris). */
export function formatClock(iso: string): string {
  const parts = CLOCK.formatToParts(new Date(iso));
  const hour = parts.find((p) => p.type === "hour")?.value ?? "0";
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return minute === "00" ? `${hour} h` : `${hour} h ${minute}`;
}

/**
 * Échéance du vote en deux formes, ou `null` sans échéance connue (jamais inventée) : la puce (« Se termine demain à 18 h ») et la fin de
 * phrase (« demain à 18 h », « le 12 novembre à 18 h ») ; `upTo` porte la préposition contractée (« jusqu'au 12 novembre à 18 h », jamais « jusqu'à le »).
 */
export function deadlinePhrase(iso: string | null, now: Date): { chip: string; until: string; upTo: string } | null {
  if (!iso) return null;
  const remaining = describeRemaining(iso, now);
  if (!remaining) return null;
  const clock = formatClock(iso);
  if (remaining === "échéance dépassée") return { chip: "Échéance dépassée", until: "l'échéance", upTo: "jusqu'à l'échéance" };
  if (remaining === "se termine aujourd'hui") return { chip: `Se termine aujourd'hui à ${clock}`, until: `aujourd'hui à ${clock}`, upTo: `jusqu'à aujourd'hui à ${clock}` };
  if (remaining === "se termine demain") return { chip: `Se termine demain à ${clock}`, until: `demain à ${clock}`, upTo: `jusqu'à demain à ${clock}` };
  const day = DAY.format(new Date(iso));
  return { chip: `Se termine le ${day}`, until: `le ${day} à ${clock}`, upTo: `jusqu'au ${day} à ${clock}` };
}

/** Accord de la participation : « Personne n'a encore voté. », « 1 personne a voté. », « 14 personnes ont voté. ». */
export function participationLine(count: number): string {
  if (count <= 0) return "Personne n'a encore voté.";
  if (count === 1) return "1 personne a voté.";
  return `${count} personnes ont voté.`;
}

/**
 * Lignes du compte rendu générées par l'API : « 1 raison(s) pour », « 5 participant(s) distinct(s) ». Le « (s) » est résolu d'après le dernier
 * nombre lu (pluriel si > 1) ; le texte des membres, entre « », n'est jamais touché.
 */
export function frenchPlurals(text: string): string {
  let last: number | null = null;
  return text.replace(/«[^»]*»|(\d+)|([\p{L}]+)\(s\)/gu, (match, digits: string | undefined, word: string | undefined) => {
    if (digits !== undefined) {
      last = Number(digits);
      return match;
    }
    if (word !== undefined) return last !== null && last > 1 ? `${word}s` : word;
    return match;
  });
}

/**
 * Ligne du compte rendu telle qu'affichée : pluriels accordés et décompte entre parenthèses (« « Texte » (10 d'accord, 0 pas d'accord) »),
 * plus court que le tiret long de l'API ; un décompte à zéro n'est pas répété (« 10 d'accord », « aucune réaction »).
 */
export function compteRenduLine(text: string): string {
  return frenchPlurals(text).replace(/(») — (\d+) d'accord, (\d+) pas d'accord\.$/u, (_m, close: string, yes: string, no: string) => {
    if (Number(yes) === 0 && Number(no) === 0) return `${close} (aucune réaction)`;
    if (Number(no) === 0) return `${close} (${yes} d'accord)`;
    if (Number(yes) === 0) return `${close} (${no} pas d'accord)`;
    return `${close} (${yes} d'accord, ${no} pas d'accord)`;
  });
}

/** Titres de section raccourcis à l'affichage (le texte de l'API reste la source pour les autres sections). */
export function compteRenduSectionTitle(key: string, titre: string): string {
  return key === "propositionVote" ? "À soumettre au vote" : titre;
}
