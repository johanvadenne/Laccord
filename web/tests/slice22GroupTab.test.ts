import { describe, expect, it } from "vitest";
import { agendaHref, announcementsHref, parseAgendaView, parseAnnouncementList, parseShowAll, tabTitle } from "../src/lib/groupTab";

describe("tranche 22 : adresses des onglets Annonces et Agenda (liste blanche)", () => {
  it("liste : valeur inconnue = en cours ; Retirées seulement pour qui peut publier", () => {
    expect(parseAnnouncementList("archives", false)).toBe("archives");
    expect(parseAnnouncementList("retirees", false)).toBe("en-cours");
    expect(parseAnnouncementList("retirees", true)).toBe("retirees");
    expect(parseAnnouncementList("<script>", true)).toBe("en-cours");
    expect(parseAnnouncementList(null, true)).toBe("en-cours");
  });
  it("vue : valeur inconnue = événements ; tout : seulement 1", () => {
    expect(parseAgendaView("sondages")).toBe("sondages");
    expect(parseAgendaView("x")).toBe("evenements");
    expect(parseShowAll("1")).toBe(true);
    expect(parseShowAll("true")).toBe(false);
  });
  it("adresses et titre", () => {
    expect(announcementsHref("g1")).toBe("/groupes/g1?onglet=annonces");
    expect(announcementsHref("g1", "archives", true)).toBe("/groupes/g1?onglet=annonces&liste=archives&tout=1");
    expect(agendaHref("g1", "sondages")).toBe("/groupes/g1?onglet=agenda&vue=sondages");
    expect(tabTitle("Annonces", "Amis de Montclair")).toBe("Annonces · Amis de Montclair · Laccord");
  });
});
