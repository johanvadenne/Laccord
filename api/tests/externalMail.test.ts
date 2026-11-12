import { describe, expect, it } from "vitest";
import { escapeHtml, headerText, renderInvitationEmail } from "../src/domain/externalMail";
import { maskEmail } from "../src/lib/publicToken";

const base = {
  targetType: "EVENEMENT" as const,
  title: "Repas des anciens",
  when: new Date("2026-11-15T11:00:00Z"),
  lieu: "Salle des fetes",
  groupName: "Village du Lac",
  inviterName: "Alice",
  recipientName: "Marie",
  anonymous: false,
  responseUrl: "https://app.example.org/i/TOKEN",
  unsubscribeUrl: "http://localhost:3001/public/opposition/un-clic/o-test", eraseUrl: "https://app.example.org/i/TOKEN/supprimer", optOutUrl: "https://app.example.org/ne-plus-ecrire/TOKEN",
};

describe("e-mail d'invitation d'une personne exterieure", () => {
  it("dit qui invite, a quoi servent les donnees, comment les supprimer et comment ne plus etre sollicite", () => {
    const mail = renderInvitationEmail(base);
    expect(mail.subject).toBe("Invitation : Repas des anciens");
    expect(mail.text).toContain("Bonjour Marie,");
    expect(mail.text).toContain("Alice (groupe « Village du Lac ») vous invite à l'événement « Repas des anciens »");
    expect(mail.text).toContain("dimanche 15 novembre à 12 h");
    expect(mail.text).toContain("Salle des fetes");
    expect(mail.text).toContain("https://app.example.org/i/TOKEN");
    expect(mail.text).toContain("À quoi servent vos données");
    expect(mail.text).toContain("30 jours après la fin");
    expect(mail.text).toContain("Supprimer mes données");
    expect(mail.text).toContain("https://app.example.org/ne-plus-ecrire/TOKEN");
    expect(mail.html).toContain('<a href="https://app.example.org/i/TOKEN">');
  });

  it("sondage anonyme : dit que la reponse est chiffree puis scellee sans lien avec l adresse ; nominatif : visible des organisateurs", () => {
    expect(renderInvitationEmail({ ...base, targetType: "SONDAGE", anonymous: true }).text).toContain("sans lien avec votre adresse");
    const nominal = renderInvitationEmail({ ...base, targetType: "SONDAGE", anonymous: false }).text;
    expect(nominal).toContain("le sondage est nominatif");
    expect(nominal).not.toContain("sans lien avec votre adresse");
  });

  it("sans nom d'invitant : le groupe seul ecrit ; sans nom de destinataire : formule neutre", () => {
    const mail = renderInvitationEmail({ ...base, inviterName: null, recipientName: null });
    expect(mail.text).toContain("Bonjour,");
    expect(mail.text).toContain("le groupe « Village du Lac » vous invite");
  });

  it("echappe le HTML (titre, noms, lieu, groupe) et neutralise les en-tetes (objet sur une ligne, sans controle)", () => {
    const hostile = '<img src=x onerror="alert(1)">';
    const mail = renderInvitationEmail({ ...base, title: `${hostile}\r\nBcc: mal@example.test`, inviterName: hostile, recipientName: hostile, lieu: hostile, groupName: hostile });
    expect(mail.html).not.toContain("<img");
    expect(mail.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.subject.length).toBeLessThanOrEqual(90);
    // Un lien malveillant ne sort pas de l'attribut href.
    const withQuote = renderInvitationEmail({ ...base, responseUrl: 'https://x.test/"><script>alert(1)</script>' });
    expect(withQuote.html).not.toContain("<script>");
  });

  it("headerText : controles, bidi, sauts de ligne remplaces, borne de longueur", () => {
    expect(headerText("a\r\nb‮c\u0000d")).toBe("a b c d");
    expect(headerText("x".repeat(300))).toHaveLength(90);
    expect(headerText("x".repeat(300), 20)).toHaveLength(20);
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });

  it("l'adresse n'apparait dans un journal que masquee", () => {
    expect(maskEmail("marie@example.test")).toBe("m***@example.test");
    expect(maskEmail("pas-une-adresse")).toBe("***");
  });
});
