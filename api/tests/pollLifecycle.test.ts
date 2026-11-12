import { describe, expect, it } from "vitest";
import {
  ANON_MIN_RESPONDENTS,
  canClosePoll,
  canCreatePoll,
  canRespondToPoll,
  computePollResults,
  computeReminderAt,
  defaultAnonyme,
  defaultResultsAfterAnswer,
  derivePollStatus,
  isDisagreement,
  pollEndInstant,
  resultsAccess,
  type PollResultsInput,
} from "../src/domain/pollLifecycle";
import type { Membership, Poll, PollOption, PollTallyRow } from "../src/domain/types";

const T0 = new Date("2026-10-20T10:00:00.000Z");
const minutes = (n: number) => new Date(T0.getTime() + n * 60_000);

function poll(over: Partial<Poll> = {}): Poll {
  return {
    id: "p1",
    groupId: "g1",
    projectId: null,
    createdByUserId: "u-admin",
    question: "Quel thème ?",
    format: "CHOIX",
    multiple: false,
    anonyme: true,
    resultatsApresReponse: false,
    endsAt: minutes(60),
    closedAt: null,
    closedByUserId: null,
    publishClaimedAt: null,
    publishNotifiedAt: null,
    reminderAt: null,
    reminderClaimedAt: null,
    reminderSentAt: null,
    resultsClaimedAt: null,
    resultsNotifiedAt: null,
    sealedAt: null,
    sealedMemberCount: null,
    anonMinRespondents: 5,
    publishAttempts: 0,
    reminderAttempts: 0,
    resultsAttempts: 0,
    debatSujetId: null,
    evenementId: null,
    createdAt: T0,
    updatedAt: T0,
    ...over,
  };
}

function member(role: Membership["role"], status: Membership["status"] = "ACTIF"): Membership {
  return { id: "m", userId: "u", groupId: "g1", role, status, exclu: false, refuseAt: null, refusVuAt: null, displayName: null, createdAt: T0 };
}

describe("statut dérivé avec l'horloge injectée", () => {
  it("est en cours strictement avant l'échéance", () => {
    expect(derivePollStatus(poll(), minutes(59))).toBe("EN_COURS");
    expect(canRespondToPoll(poll(), minutes(59))).toBe(true);
  });

  it("endsAt == now : terminé et réponse refusée (borne)", () => {
    expect(derivePollStatus(poll(), minutes(60))).toBe("TERMINE");
    expect(canRespondToPoll(poll(), minutes(60))).toBe(false);
    expect(derivePollStatus(poll(), minutes(61))).toBe("TERMINE");
  });

  it("une clôture anticipée termine le sondage dès closedAt (closedAt == now : terminé)", () => {
    const closed = poll({ closedAt: minutes(10) });
    expect(derivePollStatus(closed, minutes(9))).toBe("EN_COURS");
    expect(derivePollStatus(closed, minutes(10))).toBe("TERMINE");
    expect(canRespondToPoll(closed, minutes(10))).toBe(false);
    expect(pollEndInstant(closed).getTime()).toBe(minutes(10).getTime());
  });

  it("l'instant de fin est le plus tôt de l'échéance et de la clôture anticipée", () => {
    expect(pollEndInstant(poll()).getTime()).toBe(minutes(60).getTime());
    expect(pollEndInstant(poll({ closedAt: minutes(90) })).getTime()).toBe(minutes(60).getTime());
  });
});

describe("droits", () => {
  it("seuls un administrateur et un modérateur actifs créent et clôturent", () => {
    expect(canCreatePoll(member("ADMINISTRATEUR"))).toBe(true);
    expect(canCreatePoll(member("MODERATEUR"))).toBe(true);
    expect(canCreatePoll(member("MEMBRE"))).toBe(false);
    expect(canCreatePoll(member("ADMINISTRATEUR", "EN_ATTENTE"))).toBe(false);
    expect(canCreatePoll(member("MODERATEUR", "SUSPENDU"))).toBe(false);
    expect(canCreatePoll(null)).toBe(false);
    expect(canClosePoll(member("MODERATEUR"))).toBe(true);
    expect(canClosePoll(member("MEMBRE"))).toBe(false);
    expect(canClosePoll(null)).toBe(false);
  });
});

describe("rappel 24 h avant la clôture", () => {
  it("se place 24 h avant l'échéance", () => {
    const ends = new Date(T0.getTime() + 3 * 24 * 3600_000);
    expect(computeReminderAt(ends, T0)?.getTime()).toBe(ends.getTime() - 24 * 3600_000);
  });

  it("n'existe pas quand 24 h avant est déjà passé ou maintenant", () => {
    expect(computeReminderAt(new Date(T0.getTime() + 24 * 3600_000), T0)).toBeNull();
    expect(computeReminderAt(new Date(T0.getTime() + 2 * 3600_000), T0)).toBeNull();
    expect(computeReminderAt(new Date(T0.getTime() + 24 * 3600_000 + 1), T0)?.getTime()).toBe(T0.getTime() + 1);
  });
});

describe("réglages par défaut", () => {
  it("anonyme pour une question à choix, nominatif pour des dates", () => {
    expect(defaultAnonyme("CHOIX")).toBe(true);
    expect(defaultAnonyme("DATES")).toBe(false);
  });

  it("résultats après réponse par défaut, sauf anonyme (à la fin seulement)", () => {
    expect(defaultResultsAfterAnswer(false)).toBe(true);
    expect(defaultResultsAfterAnswer(true)).toBe(false);
  });
});

describe("accès aux résultats", () => {
  const open = poll({ anonyme: false, resultatsApresReponse: true });

  it("après réponse : cachés tant qu'on n'a pas répondu, visibles ensuite", () => {
    expect(resultsAccess({ poll: open, now: minutes(5), hasAnswered: false, participantCount: 8 })).toEqual({ visible: false, reason: "REPONDRE_D_ABORD" });
    expect(resultsAccess({ poll: open, now: minutes(5), hasAnswered: true, participantCount: 8 })).toEqual({ visible: true });
  });

  it("à la fin : cachés pendant le sondage même après avoir répondu, visibles à l'échéance", () => {
    const atEnd = poll({ anonyme: false, resultatsApresReponse: false });
    expect(resultsAccess({ poll: atEnd, now: minutes(5), hasAnswered: true, participantCount: 8 })).toEqual({ visible: false, reason: "A_LA_FIN" });
    expect(resultsAccess({ poll: atEnd, now: minutes(60), hasAnswered: false, participantCount: 8 })).toEqual({ visible: true });
  });

  it("une clôture anticipée rend les résultats visibles à tous", () => {
    const early = poll({ anonyme: false, resultatsApresReponse: false, closedAt: minutes(3) });
    expect(resultsAccess({ poll: early, now: minutes(3), hasAnswered: false, participantCount: 2 })).toEqual({ visible: true });
  });

  it("anonyme : masqué sous le seuil de répondants, même après la fin", () => {
    const anon = poll({ anonyme: true, sealedAt: minutes(60) });
    expect(ANON_MIN_RESPONDENTS).toBe(5);
    expect(resultsAccess({ poll: anon, now: minutes(61), hasAnswered: true, participantCount: 4 })).toEqual({ visible: false, reason: "SEUIL" });
    expect(resultsAccess({ poll: anon, now: minutes(61), hasAnswered: true, participantCount: 5 })).toEqual({ visible: true });
    // Le seuil du sondage (figé à sa création) prime sur la valeur par défaut.
    const low = poll({ anonyme: true, sealedAt: minutes(60), anonMinRespondents: 3 });
    expect(resultsAccess({ poll: low, now: minutes(61), hasAnswered: true, participantCount: 3 })).toEqual({ visible: true });
    expect(resultsAccess({ poll: low, now: minutes(61), hasAnswered: true, participantCount: 2 })).toEqual({ visible: false, reason: "SEUIL" });
  });

  it("anonyme : jamais visible tant que les bulletins ne sont pas scellés, même terminé et au-dessus du seuil", () => {
    const unsealed = poll({ anonyme: true, sealedAt: null });
    expect(resultsAccess({ poll: unsealed, now: minutes(61), hasAnswered: true, participantCount: 50 })).toEqual({ visible: false, reason: "SCELLEMENT" });
    expect(resultsAccess({ poll: { ...unsealed, sealedAt: minutes(61) }, now: minutes(61), hasAnswered: true, participantCount: 50 })).toEqual({ visible: true });
  });

  it("anonyme : jamais visible pendant le sondage, quel que soit le nombre de répondants (pas de fuite par différence)", () => {
    const anon = poll({ anonyme: true, resultatsApresReponse: true });
    expect(resultsAccess({ poll: anon, now: minutes(5), hasAnswered: true, participantCount: 50 })).toEqual({ visible: false, reason: "A_LA_FIN" });
  });
});

function options(n: number, format: Poll["format"] = "CHOIX"): PollOption[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `o${i + 1}`,
    pollId: "p1",
    position: i,
    label: format === "CHOIX" ? `Option ${i + 1}` : null,
    startsAt: format === "DATES" ? new Date(Date.UTC(2026, 10, 10 + i, 18)) : null,
    endsAt: null,
  }));
}

const row = (optionId: string, value: PollTallyRow["value"], count: number): PollTallyRow => ({ optionId, value, count });

describe("résultats d'une question à choix", () => {
  it("compte les personnes par option avec pourcentage du nombre de répondants", () => {
    const input: PollResultsInput = { format: "CHOIX", options: options(3), tally: [row("o1", "OUI", 6), row("o2", "OUI", 3), row("o3", "OUI", 1)], respondents: 10 };
    const r = computePollResults(input);
    expect(r.respondents).toBe(10);
    expect(r.options.map((o) => [o.optionId, o.count, o.pourcentage])).toEqual([
      ["o1", 6, 60],
      ["o2", 3, 30],
      ["o3", 1, 10],
    ]);
    expect(r.leaderOptionIds).toEqual(["o1"]);
  });

  it("choix multiple : les pourcentages peuvent dépasser 100 au total", () => {
    const r = computePollResults({ format: "CHOIX", options: options(2), tally: [row("o1", "OUI", 4), row("o2", "OUI", 4)], respondents: 5 });
    expect(r.options.map((o) => o.pourcentage)).toEqual([80, 80]);
    expect(r.leaderOptionIds).toEqual(["o1", "o2"]);
  });

  it("sans répondant : tout à zéro et aucun meneur", () => {
    const r = computePollResults({ format: "CHOIX", options: options(2), tally: [], respondents: 0 });
    expect(r.options.every((o) => o.count === 0 && o.pourcentage === 0)).toBe(true);
    expect(r.leaderOptionIds).toEqual([]);
  });

  it("arrondit au pourcent le plus proche", () => {
    const r = computePollResults({ format: "CHOIX", options: options(2), tally: [row("o1", "OUI", 1), row("o2", "OUI", 2)], respondents: 3 });
    expect(r.options.map((o) => o.pourcentage)).toEqual([33, 67]);
  });
});

describe("meilleure date", () => {
  it("le plus de Oui, puis le plus de Si besoin", () => {
    const r = computePollResults({
      format: "DATES",
      options: options(3, "DATES"),
      tally: [row("o1", "OUI", 4), row("o1", "SI_BESOIN", 1), row("o2", "OUI", 4), row("o2", "SI_BESOIN", 3), row("o3", "OUI", 2), row("o3", "SI_BESOIN", 5)],
      respondents: 6,
    });
    expect(r.bestOptionIds).toEqual(["o2"]);
    expect(r.options.find((o) => o.optionId === "o2")?.siBesoin).toBe(3);
    expect(r.options.find((o) => o.optionId === "o2")?.isBest).toBe(true);
    expect(r.options.find((o) => o.optionId === "o1")?.isBest).toBe(false);
  });

  it("égalité parfaite : toutes les dates à égalité sont mises en évidence", () => {
    const r = computePollResults({
      format: "DATES",
      options: options(3, "DATES"),
      tally: [row("o1", "OUI", 3), row("o1", "SI_BESOIN", 2), row("o3", "OUI", 3), row("o3", "SI_BESOIN", 2), row("o2", "OUI", 1)],
      respondents: 5,
    });
    expect(r.bestOptionIds).toEqual(["o1", "o3"]);
  });

  it("aucun Oui ni Si besoin : pas de meilleure date", () => {
    const r = computePollResults({ format: "DATES", options: options(2, "DATES"), tally: [row("o1", "NON", 3), row("o2", "NON", 3)], respondents: 3 });
    expect(r.bestOptionIds).toEqual([]);
  });

  it("seulement des Si besoin : la date avec le plus de Si besoin gagne", () => {
    const r = computePollResults({ format: "DATES", options: options(2, "DATES"), tally: [row("o1", "SI_BESOIN", 1), row("o2", "SI_BESOIN", 2)], respondents: 3 });
    expect(r.bestOptionIds).toEqual(["o2"]);
  });

  it("calcule Oui / Si besoin / Non et les pourcentages par date", () => {
    const r = computePollResults({
      format: "DATES",
      options: options(2, "DATES"),
      tally: [row("o1", "OUI", 2), row("o1", "SI_BESOIN", 1), row("o1", "NON", 1), row("o2", "NON", 4)],
      respondents: 4,
    });
    const first = r.options[0];
    expect([first?.count, first?.siBesoin, first?.non, first?.pourcentage]).toEqual([2, 1, 1, 50]);
  });
});

describe("seuil de désaccord (passerelle vers le débat)", () => {
  const choix = (counts: number[], respondents: number) =>
    computePollResults({ format: "CHOIX", options: options(counts.length), tally: counts.map((c, i) => row(`o${i + 1}`, "OUI", c)), respondents });

  it("désaccord quand aucune réponse ne dépasse le seuil", () => {
    expect(isDisagreement(choix([5, 5], 10), 60)).toBe(true);
    expect(isDisagreement(choix([4, 3, 3], 10), 60)).toBe(true);
  });

  it("exactement 60 % ne dépasse pas : désaccord ; 61 % dépasse", () => {
    expect(isDisagreement(choix([6, 4], 10), 60)).toBe(true);
    expect(isDisagreement(choix([61, 39], 100), 60)).toBe(false);
  });

  it("respecte le seuil du groupe", () => {
    expect(isDisagreement(choix([6, 4], 10), 50)).toBe(false);
    expect(isDisagreement(choix([7, 3], 10), 80)).toBe(true);
  });

  it("sans répondant : pas de désaccord (rien à débattre)", () => {
    expect(isDisagreement(choix([0, 0], 0), 60)).toBe(false);
  });

  it("sondage de dates : désaccord si aucune date ne dépasse le seuil en Oui", () => {
    const r = computePollResults({ format: "DATES", options: options(2, "DATES"), tally: [row("o1", "OUI", 2), row("o2", "OUI", 2)], respondents: 5 });
    expect(isDisagreement(r, 60)).toBe(true);
  });
});
