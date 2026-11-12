/**
 * Accès des personnes extérieures (tranche 12) : libellés et phrases de l'interface des organisateurs. Fonctions pures, sans
 * dépendance serveur. Chaque état est dit par un MOT (jamais par la couleur seule).
 */
import type { InvitationSummaryDto, PublicLinkSummaryDto } from "@laccord/api/contract";
import { RESPONSE_LABELS } from "./events";
import { formatDateTime } from "./announcements";
import { optionText, VALUE_LABELS } from "./polls";

export const LINK_STATUS_LABELS: Record<PublicLinkSummaryDto["statut"], string> = {
  ACTIF: "Actif",
  EXPIRE: "Expiré",
  DESACTIVE: "Désactivé",
};

export const INVITATION_STATUS_LABELS: Record<InvitationSummaryDto["statut"], string> = {
  ACTIVE: "Active",
  REMPLACEE: "Remplacée par une nouvelle invitation",
  REVOQUEE: "Révoquée",
  EXPIREE: "Expirée",
  EFFACEE: "Données effacées",
};

export const MAIL_STATE_LABELS: Record<InvitationSummaryDto["envoi"], string> = {
  EN_ATTENTE: "E-mail en attente d'envoi",
  ENVOYE: "E-mail envoyé",
  A_RENVOYER: "Envoi échoué : à renvoyer",
};

/** Mention affichée aux organisateurs pour toute réponse d'une personne sans compte (R-1134). */
export const EXTERNAL_LABEL = "Invité extérieur";

export function linkExpiryText(link: Pick<PublicLinkSummaryDto, "expiresAt">): string {
  return link.expiresAt ? `Expire le ${formatDateTime(link.expiresAt)}` : "Sans date d'expiration";
}

type OptionLike = Parameters<typeof optionText>[0] & { id: string };

/** Réponse d'une personne invitée, en une phrase (jamais d'identité pour un sondage anonyme). */
export function invitationAnswerText(inv: Pick<InvitationSummaryDto, "aRepondu" | "reponse" | "choix">, options: OptionLike[] = [], reference?: Date): string {
  if (!inv.aRepondu) return "Pas encore de réponse";
  if (inv.reponse) {
    const people = inv.reponse.reponse === "NE_VIENT_PAS" ? "" : ` (${inv.reponse.personnes} ${inv.reponse.personnes > 1 ? "personnes" : "personne"})`;
    return `${RESPONSE_LABELS[inv.reponse.reponse]}${people}`;
  }
  if (inv.choix && inv.choix.length > 0) {
    const byId = new Map(options.map((o) => [o.id, o]));
    const dated = inv.choix.some((c) => c.valeur !== "OUI");
    return inv.choix
      .filter((c) => dated || c.valeur === "OUI")
      .map((c) => {
        const o = byId.get(c.optionId);
        const label = o ? optionText(o, reference) : "Réponse";
        return dated ? `${label} : ${VALUE_LABELS[c.valeur]}` : label;
      })
      .join(" ; ");
  }
  return "A répondu (réponse anonyme : elle n'est pas reliée à la personne)";
}

/** Une invitation peut être renvoyée ou révoquée tant qu'elle est active. */
export function canActOnInvitation(inv: Pick<InvitationSummaryDto, "statut">): boolean {
  return inv.statut === "ACTIVE";
}
