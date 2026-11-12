import { describe, expect, it } from "vitest";
import { planResponse, promoteFromQueue, queuePosition, seatsRemaining, seatsTaken, waitingQueue, type SeatRow } from "../src/domain/eventSeats";

const at = (min: number) => new Date(Date.UTC(2026, 10, 1, 10, min));
const row = (userId: string, reponse: SeatRow["reponse"], personnes = 1, min = 0): SeatRow => ({ userId, reponse, personnes, respondedAt: at(min) });
const rules = (placesMax: number | null, listeAttenteActive = false) => ({ placesMax, listeAttenteActive });

describe("places restantes", () => {
  it("seuls les « Je viens » occupent des places, en personnes", () => {
    const rows = [row("a", "VIENT", 3), row("b", "PEUT_ETRE", 5), row("c", "EN_ATTENTE", 2), row("d", "NE_VIENT_PAS"), row("e", "VIENT", 2)];
    expect(seatsTaken(rows)).toBe(5);
    expect(seatsRemaining(10, rows)).toBe(5);
    expect(seatsRemaining(null, rows)).toBeNull();
    expect(seatsRemaining(4, rows)).toBe(0);
  });
});

describe("reponse sans liste d'attente", () => {
  it("illimite : toujours inscrit", () => {
    const r = planResponse(rules(null), [], "u", { reponse: "VIENT", personnes: 20 }, at(0));
    expect(r).toMatchObject({ ok: true, self: { reponse: "VIENT", personnes: 20 } });
  });
  it("derniere place, puis complet", () => {
    const rows = [row("a", "VIENT", 2)];
    expect(planResponse(rules(3), rows, "u", { reponse: "VIENT", personnes: 1 }, at(1))).toMatchObject({ ok: true, self: { reponse: "VIENT" } });
    expect(planResponse(rules(3), rows, "u", { reponse: "VIENT", personnes: 2 }, at(1))).toMatchObject({ ok: false, error: "FULL" });
    expect(planResponse(rules(2), rows, "u", { reponse: "VIENT", personnes: 1 }, at(1))).toMatchObject({ ok: false, error: "FULL", message: "Cet événement est complet." });
  });
  it("« Peut-etre » et « Non » ne consomment ni ne demandent de place, meme quand c'est complet", () => {
    const rows = [row("a", "VIENT", 2)];
    expect(planResponse(rules(2), rows, "u", { reponse: "PEUT_ETRE", personnes: 4 }, at(1))).toMatchObject({ ok: true, self: { reponse: "PEUT_ETRE", personnes: 4 } });
    expect(planResponse(rules(2), rows, "u", { reponse: "NE_VIENT_PAS", personnes: 9 }, at(1))).toMatchObject({ ok: true, self: { reponse: "NE_VIENT_PAS", personnes: 1 } });
  });
  it("un inscrit qui augmente son nombre sans place garde son inscription (refus), puis peut le reduire", () => {
    const rows = [row("u", "VIENT", 2), row("a", "VIENT", 2)];
    expect(planResponse(rules(4), rows, "u", { reponse: "VIENT", personnes: 3 }, at(5))).toMatchObject({ ok: false, error: "FULL" });
    expect(planResponse(rules(4), rows, "u", { reponse: "VIENT", personnes: 1 }, at(5))).toMatchObject({ ok: true, self: { personnes: 1 } });
  });
});

describe("liste d'attente FIFO", () => {
  it("complet : on entre en attente, avec un rang stable", () => {
    const rows = [row("a", "VIENT", 2, 0)];
    const first = planResponse(rules(2, true), rows, "b", { reponse: "VIENT", personnes: 1 }, at(1));
    expect(first).toMatchObject({ ok: true, self: { reponse: "EN_ATTENTE" } });
    if (!first.ok) throw new Error();
    const second = planResponse(rules(2, true), first.rows, "c", { reponse: "VIENT", personnes: 1 }, at(2));
    if (!second.ok) throw new Error();
    expect(waitingQueue(second.rows).map((r) => r.userId)).toEqual(["b", "c"]);
    expect(queuePosition(second.rows, "c")).toBe(2);
    // b re-repond (nombre de personnes) : il garde son rang
    const again = planResponse(rules(2, true), second.rows, "b", { reponse: "VIENT", personnes: 2 }, at(9));
    if (!again.ok) throw new Error();
    expect(queuePosition(again.rows, "b")).toBe(1);
    expect(again.rows.find((r) => r.userId === "b")?.respondedAt).toEqual(at(1));
  });

  it("desistement : la premiere personne en attente est inscrite, la suivante attend", () => {
    const rows = [row("a", "VIENT", 1, 0), row("b", "EN_ATTENTE", 1, 1), row("c", "EN_ATTENTE", 1, 2)];
    const r = planResponse(rules(1, true), rows, "a", { reponse: "NE_VIENT_PAS", personnes: 1 }, at(5));
    if (!r.ok) throw new Error();
    expect(r.promoted).toEqual(["b"]);
    expect(r.rows.find((x) => x.userId === "b")?.reponse).toBe("VIENT");
    expect(r.rows.find((x) => x.userId === "c")?.reponse).toBe("EN_ATTENTE");
  });

  it("passer en « Peut-etre » libere aussi la place", () => {
    const rows = [row("a", "VIENT", 1, 0), row("b", "EN_ATTENTE", 1, 1)];
    const r = planResponse(rules(1, true), rows, "a", { reponse: "PEUT_ETRE", personnes: 1 }, at(5));
    if (!r.ok) throw new Error();
    expect(r.promoted).toEqual(["b"]);
  });

  it("reduction du nombre de personnes : promeut tant que ca tient, strictement dans l'ordre", () => {
    const rows = [row("a", "VIENT", 4, 0), row("b", "EN_ATTENTE", 2, 1), row("c", "EN_ATTENTE", 1, 2)];
    const r = planResponse(rules(4, true), rows, "a", { reponse: "VIENT", personnes: 1 }, at(5));
    if (!r.ok) throw new Error();
    expect(r.promoted).toEqual(["b", "c"]);
    expect(seatsTaken(r.rows)).toBe(4);
  });

  it("SEC-M1 « first-fit » : une entree trop grande pour la place libre est sautee, les suivantes qui tiennent sont promues (ordre d'arrivee conserve)", () => {
    const rows = [row("a", "VIENT", 3, 0), row("b", "EN_ATTENTE", 3, 1), row("c", "EN_ATTENTE", 1, 2)];
    // 1 place libre : b (3 personnes) ne tient pas et ne bloque PLUS la file ; c (1 personne) est promu.
    expect(promoteFromQueue(4, rows).promoted).toEqual(["c"]);
    // b garde sa priorite : des que la place suffit, il passe avant les suivants.
    const more = promoteFromQueue(7, rows);
    expect(more.promoted).toEqual(["b", "c"]);
    const exact = promoteFromQueue(6, [row("a", "VIENT", 3, 0), row("b", "EN_ATTENTE", 3, 1), row("c", "EN_ATTENTE", 1, 2), row("d", "EN_ATTENTE", 1, 3)]);
    expect(exact.promoted).toEqual(["b"]);
  });

  it("une grande entree ne peut pas affamer les petites derriere elle (une personne inscrite seule qui se desiste libere de la place)", () => {
    const rows = [row("a", "VIENT", 1, 0), row("big", "EN_ATTENTE", 5, 1), row("s1", "EN_ATTENTE", 1, 2), row("s2", "EN_ATTENTE", 1, 3)];
    const r = planResponse(rules(2, true), rows, "a", { reponse: "NE_VIENT_PAS", personnes: 1 }, at(9));
    if (!r.ok) throw new Error();
    expect(r.promoted).toEqual(["s1", "s2"]);
  });

  it("hausse de limite (ou illimite) : promotion en cascade", () => {
    const rows = [row("a", "VIENT", 2, 0), row("b", "EN_ATTENTE", 2, 1), row("c", "EN_ATTENTE", 2, 2), row("d", "EN_ATTENTE", 2, 3)];
    expect(promoteFromQueue(6, rows).promoted).toEqual(["b", "c"]);
    expect(promoteFromQueue(null, rows).promoted).toEqual(["b", "c", "d"]);
  });

  it("une personne qui entre sans file et avec de la place est inscrite tout de suite (et non notifiee comme promue)", () => {
    const r = planResponse(rules(5, true), [row("a", "VIENT", 1)], "u", { reponse: "VIENT", personnes: 2 }, at(1));
    if (!r.ok) throw new Error();
    expect(r.self.reponse).toBe("VIENT");
    expect(r.promoted).toEqual([]);
  });

  it("un nouvel arrivant ne double pas une file existante meme si ses places tiennent", () => {
    const rows = [row("a", "VIENT", 3, 0), row("b", "EN_ATTENTE", 3, 1)];
    const r = planResponse(rules(4, true), rows, "u", { reponse: "VIENT", personnes: 1 }, at(2));
    if (!r.ok) throw new Error();
    // b (3 places) ne tient pas (1 libre) et est saute ; u (1 personne) entre dans la file derriere lui puis tient dans la place libre.
    expect(r.self.reponse).toBe("VIENT");
    expect(queuePosition(r.rows, "b")).toBe(1);
  });

  it("departage deterministe a egalite de date (userId)", () => {
    const rows = [row("z", "EN_ATTENTE", 1, 1), row("m", "EN_ATTENTE", 1, 1)];
    expect(waitingQueue(rows).map((r) => r.userId)).toEqual(["m", "z"]);
  });
});
