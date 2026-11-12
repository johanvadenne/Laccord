/**
 * Sondages rapides (tranche 11) : libellés, phrases d'état et textes accessibles. Fonctions pures, sans dépendance
 * serveur : utilisables par les pages, les composants et les tests. Fuseau d'affichage : Europe/Paris.
 */
import type { PollAnswerValueDto, PollDetailResponse, PollResponseDto, PollResultsResponse } from "@laccord/api/contract";
import { POLL_ANON_MIN_DEFAULT } from "@laccord/api/contract";
import { calendarDay, formatLongDate } from "./dates";
import { formatEventHour, formatEventWhen, plural } from "./events";

export const VALUE_ORDER = ["OUI", "SI_BESOIN", "NON"] as const satisfies readonly PollAnswerValueDto[];

/** Les trois réponses d'une date, dites par un MOT (jamais par la couleur ni l'icône seules). */
export const VALUE_LABELS: Record<PollAnswerValueDto, string> = { OUI: "Oui", SI_BESOIN: "Si besoin", NON: "Non" };

export function isAnswerValue(value: unknown): value is PollAnswerValueDto {
  return VALUE_ORDER.some((v) => v === value);
}

export const FORMAT_LABELS = { CHOIX: "Question à choix", DATES: "Sondage de dates" } as const;

/** Nombre minimal de répondants d'un sondage anonyme (même valeur que l'API : `seuilAnonymeMin` du contrat). */
export const DEFAULT_ANON_MIN = POLL_ANON_MIN_DEFAULT;

type OptionLike = Pick<PollResponseDto["options"][number], "label" | "startsAt" | "endsAt">;

/** Texte d'une réponse possible : le libellé, ou la date en toutes lettres (« samedi 14 novembre, 18 h »). */
export function optionText(option: OptionLike, reference?: Date): string {
  if (option.label !== null) return option.label;
  if (option.startsAt === null) return "Date";
  return formatEventWhen(option.startsAt, option.endsAt, reference);
}

/** Nom accessible d'un bouton radio d'un tableau de dates : « samedi 14 novembre, 18 h : Oui ». */
export function rowLabel(option: OptionLike, valueLabel: string, reference?: Date): string {
  return `${optionText(option, reference)} : ${valueLabel}`;
}

type DeadlinePoll = Pick<PollResponseDto, "statut" | "endsAt" | "closedAt">;

/** « Se termine dans 2 jours », « Se termine demain à 12 h », « Terminé le 18 octobre 2026 », « Clôturé le … ». */
export function deadlineText(poll: DeadlinePoll, now: Date): string {
  if (poll.statut === "TERMINE") {
    if (poll.closedAt && new Date(poll.closedAt).getTime() < new Date(poll.endsAt).getTime()) return `Clôturé le ${formatLongDate(poll.closedAt)}`;
    return `Terminé le ${formatLongDate(poll.endsAt)}`;
  }
  const days = calendarDay(new Date(poll.endsAt)) - calendarDay(now);
  if (days <= 0) return `Se termine aujourd'hui à ${formatEventHour(poll.endsAt)}`;
  if (days === 1) return `Se termine demain à ${formatEventHour(poll.endsAt)}`;
  if (days <= 7) return `Se termine dans ${days} jours`;
  return `Se termine le ${formatLongDate(poll.endsAt)}`;
}

/** Mode d'anonymat, affiché AVANT de répondre (R-1095). */
export function anonymityText(poll: Pick<PollResponseDto, "anonyme">, anonMin: number = DEFAULT_ANON_MIN): { title: string; detail: string } {
  if (poll.anonyme) {
    return {
      title: "Sondage anonyme",
      detail: `Votre choix est chiffré par le serveur tant que le sondage court : les autres membres, les administrateurs du groupe et quiconque lit la base de données sans la clé du serveur ne peuvent pas savoir qui a répondu quoi. Ce n'est pas une protection contre celui qui détient à la fois la base de données et la clé du serveur. Les résultats s'affichent à la fin du sondage, à partir de ${anonMin} répondants. Vous pouvez modifier votre réponse jusqu'à la fin.`,
    };
  }
  return {
    title: "Réponses nominatives",
    detail: "Les administrateurs et modérateurs voient qui a répondu quoi. Les autres membres ne voient que les résultats d'ensemble. Vous pouvez modifier votre réponse jusqu'à la fin.",
  };
}

export function visibilityText(poll: Pick<PollResponseDto, "anonyme" | "resultatsApresReponse">): string {
  return !poll.anonyme && poll.resultatsApresReponse ? "Les résultats sont visibles dès que vous avez répondu." : "Les résultats sont visibles à la fin du sondage.";
}

export function hiddenReasonText(reason: NonNullable<PollDetailResponse["resultatsMasquesRaison"]>, anonMin: number = DEFAULT_ANON_MIN): string {
  if (reason === "REPONDRE_D_ABORD") return "Répondez au sondage pour voir les résultats.";
  if (reason === "A_LA_FIN") return "Les résultats seront visibles à la fin du sondage.";
  if (reason === "SCELLEMENT") return "Le sondage vient de se terminer : les réponses sont en cours de mise sous scellé. Rechargez la page dans un instant.";
  return `Pas assez de réponses pour protéger l'anonymat : les résultats d'un sondage anonyme ne s'affichent qu'à partir de ${anonMin} répondants.`;
}

/** « Années 80 : 3 personnes, 60 % » : nombre et pourcentage toujours ensemble (RGAA, fiche Résultats §8). */
export function barText(label: string, nombre: number, pourcentage: number): string {
  return `${label} : ${nombre} ${plural(nombre, "personne", "personnes")}, ${pourcentage} %`;
}

export function answerTotalText(n: number): string {
  if (n <= 0) return "Personne n'a répondu pour le moment.";
  return n === 1 ? "1 personne a répondu." : `${n} personnes ont répondu.`;
}

/** Meilleure(s) date(s) en TEXTE (R-1101) : jamais seulement par une couleur. */
export function bestDateText(labels: string[]): string | null {
  if (labels.length === 0) return null;
  if (labels.length === 1) return `Meilleure date : ${labels[0]}`;
  return `Meilleures dates (égalité) : ${labels.join(" ; ")}`;
}

/** Ligne 📊 de « À la une » : la mention « Sondage indicatif » précède la question. */
export function pollUneLine(poll: Pick<PollResponseDto, "question">): string {
  return `Sondage indicatif : ${poll.question}`;
}

export type PollResultsView = NonNullable<PollResultsResponse["resultats"]>;
