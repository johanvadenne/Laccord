import { describe, expect, it } from "vitest";
import { buildEventIcs, escapeIcsText, foldIcsLine, formatIcsUtc, icsFileName } from "../src/domain/eventIcs";
import { event } from "./support/eventFixtures";

const NOW = new Date("2026-10-19T08:00:00Z");

/** Mini parseur : deplie les lignes et sépare nom;params:valeur, comme le ferait un client de calendrier. */
function parse(ics: string): Array<{ name: string; value: string }> {
  expect(ics.endsWith("\r\n")).toBe(true);
  const unfolded = ics.replace(/\r\n[ \t]/g, "");
  return unfolded
    .split("\r\n")
    .filter((l) => l.length > 0)
    .map((l) => {
      const i = l.indexOf(":");
      return { name: l.slice(0, i).split(";")[0] ?? "", value: l.slice(i + 1) };
    });
}

describe("echappement RFC 5545", () => {
  it("echappe le backslash, le point-virgule, la virgule et les retours a la ligne", () => {
    expect(escapeIcsText("a,b;c\\d\ne\r\nf")).toBe("a\\,b\\;c\\\\d\\ne\\nf");
  });
  it("les separateurs de ligne Unicode (NEL, LS, PS) sont traites comme des retours a la ligne", () => {
    const sep = [0x85, 0x2028, 0x2029].map((c) => String.fromCharCode(c));
    for (const c of sep) expect(escapeIcsText(`a${c}ATTENDEE:x`)).toBe("a\\nATTENDEE:x");
  });

  it("retire les caracteres de controle et NUL", () => {
    expect(escapeIcsText("a\u0000b\u0007c\td")).toBe("abc\td");
  });
});

describe("pliage a 75 octets", () => {
  it("ne plie pas une ligne courte", () => expect(foldIcsLine("SUMMARY:court")).toBe("SUMMARY:court"));

  it("chaque ligne physique fait au plus 75 octets, la continuation commence par une espace, et le depliage redonne la ligne", () => {
    const long = "DESCRIPTION:" + "x".repeat(300);
    const folded = foldIcsLine(long);
    const physical = folded.split("\r\n");
    expect(physical.length).toBeGreaterThan(1);
    for (const l of physical) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    for (const l of physical.slice(1)) expect(l.startsWith(" ")).toBe(true);
    expect(folded.replace(/\r\n /g, "")).toBe(long);
  });

  it("ne coupe jamais un caractere multi-octets (accents, emoji)", () => {
    const long = "SUMMARY:" + "é".repeat(80) + "📅".repeat(30);
    const folded = foldIcsLine(long);
    for (const l of folded.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, "")).toBe(long);
    expect(folded).not.toContain("�");
  });
});

describe("fichier .ics", () => {
  it("structure valide : calendrier, un evenement, UID stable, DTSTAMP, UTC, CRLF", () => {
    const ics = buildEventIcs({ event: event({ id: "abc-123" }), now: NOW, url: "https://app.example.test/groupes/g1/evenements/abc-123" });
    const props = parse(ics);
    const names = props.map((p) => p.name);
    expect(names[0]).toBe("BEGIN");
    expect(props[0]?.value).toBe("VCALENDAR");
    expect(props.at(-1)).toEqual({ name: "END", value: "VCALENDAR" });
    expect(names.filter((n) => n === "BEGIN")).toHaveLength(2);
    const get = (n: string) => props.find((p) => p.name === n)?.value;
    expect(get("VERSION")).toBe("2.0");
    expect(get("UID")).toBe("abc-123@laccord");
    expect(get("DTSTAMP")).toBe("20261019T080000Z");
    expect(get("DTSTART")).toBe("20261115T110000Z");
    expect(get("DTEND")).toBe("20261115T140000Z");
    expect(get("SUMMARY")).toBe("Repas des anciens");
    expect(get("LOCATION")).toBe("Salle des fetes");
    expect(get("STATUS")).toBe("CONFIRMED");
    expect(get("URL")).toBe("https://app.example.test/groupes/g1/evenements/abc-123");
    // aucune fin de ligne nue
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("l'UID est stable d'un telechargement a l'autre (la date de generation seule change)", () => {
    const e = event({ id: "same" });
    const a = parse(buildEventIcs({ event: e, now: NOW })).find((p) => p.name === "UID");
    const b = parse(buildEventIcs({ event: e, now: new Date("2027-01-01T00:00:00Z") })).find((p) => p.name === "UID");
    expect(a).toEqual(b);
  });

  it("sans heure de fin : DTEND = debut + 2 h", () => {
    const props = parse(buildEventIcs({ event: event({ endsAt: null }), now: NOW }));
    expect(props.find((p) => p.name === "DTEND")?.value).toBe("20261115T130000Z");
  });

  it("annule : STATUS:CANCELLED et motif dans la description", () => {
    const props = parse(buildEventIcs({ event: event({ status: "ANNULE", motifAnnulation: "Orage, salle fermee" }), now: NOW }));
    expect(props.find((p) => p.name === "STATUS")?.value).toBe("CANCELLED");
    expect(props.find((p) => p.name === "DESCRIPTION")?.value).toContain("Orage\\, salle fermee");
  });

  it("injection : un titre, un lieu ou une description avec des retours a la ligne ne cree aucune propriete", () => {
    const evil = "Fete\r\nATTENDEE:mailto:pirate@example.test\r\nEND:VEVENT\r\nBEGIN:VEVENT";
    const ics = buildEventIcs({ event: event({ titre: evil, lieu: `Lieu${"\n"}ORGANIZER:mailto:x@example.test`, description: "ok\r\nX-EVIL:1" }), now: NOW });
    const props = parse(ics);
    expect(props.some((p) => p.name === "ATTENDEE" || p.name === "ORGANIZER" || p.name === "X-EVIL")).toBe(false);
    expect(props.filter((p) => p.name === "BEGIN")).toHaveLength(2);
    expect(props.filter((p) => p.name === "END")).toHaveLength(2);
    expect(props.find((p) => p.name === "SUMMARY")?.value).toContain("\\nATTENDEE:mailto:pirate@example.test");
  });

  it("un titre tres long est plie sans perte", () => {
    const titre = "Journee nettoyage du lac, avec cafe offert; " + "tres ".repeat(60);
    const ics = buildEventIcs({ event: event({ titre }), now: NOW });
    for (const l of ics.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    const summary = parse(ics).find((p) => p.name === "SUMMARY")?.value;
    expect(summary).toBe(escapeIcsText(titre));
  });

  it("SEQUENCE suit la revision du CONTENU (0 a la creation, +1 a chaque changement visible)", () => {
    const get = (rev: number) => parse(buildEventIcs({ event: event({ contentRevision: rev }), now: NOW })).find((p) => p.name === "SEQUENCE")?.value;
    expect(get(0)).toBe("0");
    expect(get(3)).toBe("3");
  });

  it("l'URL n'est pas echappee comme un texte (une virgule ou un point-virgule reste tel quel)", () => {
    const url = "https://app.example.test/groupes/g1/evenements/abc?a=1,2;b=3";
    const line = buildEventIcs({ event: event(), now: NOW, url }).replace(/\r\n[ \t]/g, "").split("\r\n").find((l) => l.startsWith("URL:"));
    expect(line).toBe(`URL:${url}`);
  });

  it("une URL contenant un saut de ligne n'ouvre pas de nouvelle propriete", () => {
    const ics = buildEventIcs({ event: event(), now: NOW, url: "https://x.test/a\r\nATTENDEE:mailto:evil@x.test" });
    expect(ics).not.toMatch(/^ATTENDEE/m);
  });
});

describe("utilitaires", () => {
  it("formatIcsUtc", () => expect(formatIcsUtc(new Date("2026-03-29T01:00:00.000Z"))).toBe("20260329T010000Z"));
  it("nom de fichier assaini : ASCII, pas de separateur de chemin, pas d'extension piegee", () => {
    expect(icsFileName("Repas des anciens !")).toBe("repas-des-anciens.ics");
    expect(icsFileName("../../etc/passwd\r\nX")).toBe("etc-passwd-x.ics");
    expect(icsFileName("Fête de l'été — « spéciale »")).toBe("fete-de-l-ete-speciale.ics");
    expect(icsFileName("🎉🎉")).toBe("evenement.ics");
    expect(icsFileName("a".repeat(200)).length).toBeLessThanOrEqual(44);
  });
});
