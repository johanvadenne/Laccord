import { describe, expect, it } from "vitest";
import { extractInvitationToken } from "../src/lib/invitationToken";

const TOKEN = "kT3x9Qp_aB-7Zc2LmN8vRwYd4Hs";

describe("extractInvitationToken — saisie d'un lien ou d'un code d'invitation (R-201)", () => {
  it("accepte le code seul, avec ou sans espaces autour", () => {
    expect(extractInvitationToken(TOKEN)).toBe(TOKEN);
    expect(extractInvitationToken(`  ${TOKEN}\n`)).toBe(TOKEN);
  });

  it("accepte un lien complet ou un chemin /rejoindre/<code>, avec requête ou fragment", () => {
    expect(extractInvitationToken(`https://app.vad-n.fr/rejoindre/${TOKEN}`)).toBe(TOKEN);
    expect(extractInvitationToken(`http://localhost:3000/rejoindre/${TOKEN}?x=1#y`)).toBe(TOKEN);
    expect(extractInvitationToken(`/rejoindre/${TOKEN}`)).toBe(TOKEN);
    expect(extractInvitationToken(`https://app.vad-n.fr/rejoindre/${TOKEN}/`)).toBe(TOKEN);
  });

  it("refuse le vide, les codes trop courts ou avec des caractères inattendus", () => {
    expect(extractInvitationToken("")).toBeNull();
    expect(extractInvitationToken("   ")).toBeNull();
    expect(extractInvitationToken("abc")).toBeNull();
    expect(extractInvitationToken("code avec espaces et ponctuation !")).toBeNull();
    expect(extractInvitationToken("../../etc/passwd")).toBeNull();
  });

  it("refuse un lien qui n'est pas une invitation (autre chemin), même avec un segment plausible", () => {
    expect(extractInvitationToken(`https://exemple.org/autre/${TOKEN}`)).toBeNull();
    expect(extractInvitationToken(`https://exemple.org/${TOKEN}`)).toBeNull();
    expect(extractInvitationToken("javascript:alert(1)")).toBeNull();
  });
});
