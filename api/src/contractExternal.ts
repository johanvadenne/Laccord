import { z } from "@hono/zod-openapi";
import { hasLineBreak, hasTab, hasUnsafeTextChars } from "./domain/textSafety";

/**
 * Contrat de l'accès des personnes extérieures (tranche 12), partagé entre l'API et le web.
 * Aucun schéma ne porte un jeton en clair hors du corps de création d'un lien public (affiché UNE fois) et des en-têtes/corps
 * de requête des personnes extérieures.
 */
const safeText = (min: number, max: number) =>
  z
    .string()
    .min(min)
    .max(max)
    .refine((v) => !hasUnsafeTextChars(v), "Ce champ contient un caractère non autorisé.");

const idSchema = safeText(1, 64);
const isoDateTime = z.string().datetime({ offset: true });

export const publicLinkTargetSchema = z.enum(["ANNONCE", "EVENEMENT"]);
export const invitationTargetSchema = z.enum(["EVENEMENT", "SONDAGE"]);
export const publicLinkStatusSchema = z.enum(["ACTIF", "EXPIRE", "DESACTIVE"]);
export const invitationStatusSchema = z.enum(["ACTIVE", "REMPLACEE", "REVOQUEE", "EXPIREE", "EFFACEE"]);
export const invitationMailStateSchema = z.enum(["EN_ATTENTE", "ENVOYE", "A_RENVOYER"]);

// --- Organisateurs ------------------------------------------------------------------------------------------------
export const createPublicLinkBodySchema = z.object({
  cible: publicLinkTargetSchema,
  cibleId: idSchema,
  /** Facultative : un an au plus, dans le futur. */
  expiresAt: isoDateTime.nullish(),
});
export type CreatePublicLinkBody = z.infer<typeof createPublicLinkBodySchema>;

export const publicLinkSummarySchema = z.object({
  id: z.string(),
  cible: publicLinkTargetSchema,
  cibleId: z.string(),
  statut: publicLinkStatusSchema,
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  disabledAt: z.string().nullable(),
});
export type PublicLinkSummaryDto = z.infer<typeof publicLinkSummarySchema>;

export const createPublicLinkResponseSchema = publicLinkSummarySchema.extend({
  /** Le jeton n'est affiché QU'UNE FOIS, à la création (seule son empreinte est conservée). */
  token: z.string(),
  url: z.string(),
});
export type CreatePublicLinkResponse = z.infer<typeof createPublicLinkResponseSchema>;

export const publicLinksListResponseSchema = z.array(publicLinkSummarySchema);

const singleLineName = z
  .string()
  .max(80)
  .refine((v) => !hasUnsafeTextChars(v) && !hasLineBreak(v) && !hasTab(v), "Le nom contient un caractère non autorisé ou un saut de ligne.");

export const inviteBodySchema = z.object({
  cible: invitationTargetSchema,
  cibleId: idSchema,
  email: z.string().min(3).max(254),
  nom: singleLineName.nullish(),
});
export type InviteBody = z.infer<typeof inviteBodySchema>;

export const invitationSummarySchema = z.object({
  id: z.string(),
  cible: invitationTargetSchema,
  cibleId: z.string(),
  /** Adresse en clair, réservée aux organisateurs de l'élément ; `null` si la personne n'est plus joignable. */
  email: z.string().nullable(),
  nom: z.string().nullable(),
  statut: invitationStatusSchema,
  envoi: invitationMailStateSchema,
  createdAt: z.string(),
  expireAt: z.string(),
  aRepondu: z.boolean(),
  /** Événement : la réponse de la personne. */
  reponse: z.object({ reponse: z.enum(["VIENT", "PEUT_ETRE", "NE_VIENT_PAS", "EN_ATTENTE"]), personnes: z.number().int() }).nullable(),
  /** Sondage NOMINATIF : ses choix. Toujours `null` pour un sondage anonyme. */
  choix: z.array(z.object({ optionId: z.string(), valeur: z.enum(["OUI", "SI_BESOIN", "NON"]) })).nullable(),
  /** Mention affichée aux organisateurs (R-1134) : « Invité extérieur ». */
  exterieur: z.literal(true),
});
export type InvitationSummaryDto = z.infer<typeof invitationSummarySchema>;
export const invitationsListResponseSchema = z.array(invitationSummarySchema);

export const listByTargetQuerySchema = z.object({ cible: z.string().max(20), cibleId: idSchema });

/** Demande d'adhésion depuis un lien public (authentifiée) : le jeton voyage dans le corps, jamais dans l'URL. */
export const joinFromLinkBodySchema = z.object({ token: z.string().min(1).max(512) });
export const joinFromLinkResponseSchema = z.object({ groupe: z.string(), statut: z.enum(["INVITE", "EN_ATTENTE", "ACTIF", "SUSPENDU", "PARTI"]) });
export type JoinFromLinkResponse = z.infer<typeof joinFromLinkResponseSchema>;

// --- Personnes extérieures (sans compte) ------------------------------------------------------------------------------
export const publicLinkViewSchema = z.object({
  type: publicLinkTargetSchema,
  groupe: z.string(),
  titre: z.string(),
  texte: z.string().nullable(),
  niveau: z.enum(["INFORMATION", "IMPORTANT", "URGENT"]).nullable(),
  publieLe: z.string().nullable(),
  categorie: z.enum(["FETE", "REUNION", "CHANTIER", "SORTIE", "AUTRE"]).nullable(),
  debut: z.string().nullable(),
  fin: z.string().nullable(),
  lieu: z.string().nullable(),
  statut: z.enum(["A_VENIR", "EN_COURS", "TERMINE", "ANNULE", "EN_ATTENTE_VALIDATION", "REFUSE"]).nullable(),
});
export type PublicLinkViewDto = z.infer<typeof publicLinkViewSchema>;

const ownLineSchema = z.object({ optionId: z.string(), valeur: z.enum(["OUI", "SI_BESOIN", "NON"]) });

export const invitationViewSchema = z.object({
  type: invitationTargetSchema,
  groupe: z.string(),
  invitePar: z.string().nullable(),
  nom: z.string().nullable(),
  evenement: z
    .object({
      titre: z.string(),
      description: z.string().nullable(),
      categorie: z.enum(["FETE", "REUNION", "CHANTIER", "SORTIE", "AUTRE"]),
      debut: z.string(),
      fin: z.string().nullable(),
      lieu: z.string().nullable(),
      statut: z.enum(["A_VENIR", "EN_COURS", "TERMINE", "ANNULE", "EN_ATTENTE_VALIDATION", "REFUSE"]),
      peutRepondre: z.boolean(),
      reponseAvant: z.string(),
      personnesMax: z.number().int(),
      reponse: z.object({ reponse: z.enum(["VIENT", "PEUT_ETRE", "NE_VIENT_PAS", "EN_ATTENTE"]), personnes: z.number().int() }).nullable(),
    })
    .nullable(),
  sondage: z
    .object({
      question: z.string(),
      format: z.enum(["CHOIX", "DATES"]),
      multiple: z.boolean(),
      anonyme: z.boolean(),
      fin: z.string(),
      options: z.array(z.object({ id: z.string(), position: z.number().int(), label: z.string().nullable(), debut: z.string().nullable(), fin: z.string().nullable() })),
      peutRepondre: z.boolean(),
      aRepondu: z.boolean(),
      reponses: z.array(ownLineSchema).nullable(),
    })
    .nullable(),
});
export type InvitationViewDto = z.infer<typeof invitationViewSchema>;

export const respondInvitationBodySchema = z
  .object({
    evenement: z.object({ reponse: z.enum(["VIENT", "PEUT_ETRE", "NE_VIENT_PAS"]), personnes: z.number().int().min(1).max(20).optional() }).optional(),
    sondage: z.array(z.object({ optionId: idSchema, valeur: z.enum(["OUI", "SI_BESOIN", "NON"]).optional() })).max(10).optional(),
  })
  .refine((v) => (v.evenement === undefined) !== (v.sondage === undefined), "Indiquez soit une réponse d'événement, soit une réponse de sondage.");
export type RespondInvitationBody = z.infer<typeof respondInvitationBodySchema>;

export const erasedResponseSchema = z.object({ effacee: z.literal(true) });
/** Page « ne plus m'écrire » : AUCUNE information tirée du jeton (même réponse pour tous) ; `groupe` reste nul. */
export const optOutInfoResponseSchema = z.object({ groupe: z.string().nullable() });

/** Totaux des invités extérieurs d'un élément : vivants + totaux anonymes conservés après l'effacement des données. */
export type ExternalTotalsResponse = z.infer<typeof externalTotalsResponseSchema>;
export const externalTotalsResponseSchema = z.object({
  lignes: z.array(z.object({ reponse: z.enum(["VIENT", "PEUT_ETRE", "NE_VIENT_PAS", "PARTICIPANT"]), repondants: z.number().int(), personnes: z.number().int() })),
});
export const optOutDoneResponseSchema = z.object({ fait: z.literal(true) });
