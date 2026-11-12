import { z } from "@hono/zod-openapi";
import { personNameProblem } from "./domain/personName";

/**
 * Contrat du compte (tranche 15) : profil, nom par groupe, adresse, affichage, appareils, export, suppression, decouverte.
 * Partage entre l'API et le web. Aucun schema ne porte un jeton ou un code hors des corps de saisie de la personne.
 */

/** Nom d'une personne (nom principal ou nom choisi dans un groupe) : longueur, caractères, libellés réservés (voir domain/personName.ts). */
export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Le nom affiché est obligatoire.")
  .max(80, "Le nom affiché est trop long (80 caractères maximum).")
  .superRefine((value, ctx) => {
    const problem = personNameProblem(value);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
  });

// --- Profil et nom par groupe (R-1300 a R-1304) -------------------------------------------------------------------
export const updateProfileBodySchema = z.object({ name: displayNameSchema });
export type UpdateProfileBody = z.infer<typeof updateProfileBodySchema>;
export const updateProfileResponseSchema = z.object({ name: z.string() });

/** `name = null` efface le nom choisi dans le groupe. */
export const setGroupNameBodySchema = z.object({ name: displayNameSchema.nullable() });
export type SetGroupNameBody = z.infer<typeof setGroupNameBodySchema>;
export const setGroupNameResponseSchema = z.object({ displayName: z.string().nullable() });

export const groupNameItemSchema = z.object({
  groupId: z.string(),
  groupName: z.string(),
  displayName: z.string().nullable(),
  nomPrenomExiges: z.boolean(),
});
export type GroupNameItemDto = z.infer<typeof groupNameItemSchema>;
export const groupNamesResponseSchema = z.object({ groupes: z.array(groupNameItemSchema) });
export type GroupNamesResponse = z.infer<typeof groupNamesResponseSchema>;

export const setNomPrenomExigesBodySchema = z.object({ value: z.boolean() });
export type SetNomPrenomExigesBody = z.infer<typeof setNomPrenomExigesBodySchema>;

// --- Fiche d'un membre (doc/fiche-membre-et-decouverte.md, partie A) ------------------------------------------------
export const memberCardResponseSchema = z.object({
  userId: z.string(),
  name: z.string().nullable(),
  /** R-1303 : administrateurs seulement, et seulement si le nom principal diffère du nom du groupe. */
  principalName: z.string().nullable(),
  role: z.enum(["ADMINISTRATEUR", "MODERATEUR", "MEMBRE"]),
  membreDepuis: z.string(),
  self: z.boolean(),
  /** Tranche 17 : suspension en cours (la personne n'est pas membre actif : son rôle ne peut pas être changé, et un administrateur suspendu n'est pas compté). */
  suspended: z.boolean(),
  /** Administrateurs et modérateurs seulement (jamais le motif) ; `null` pour les autres. */
  sanctionsEnCours: z.array(z.object({ niveau: z.enum(["AVERTISSEMENT", "RESTRICTION", "SUSPENSION", "EXCLUSION"]), expireAt: z.string().nullable() })).nullable(),
  actions: z.object({ canModerate: z.boolean(), canSuspendOrExclude: z.boolean() }),
});
export type MemberCardResponse = z.infer<typeof memberCardResponseSchema>;

// --- Preferences d'affichage et decouverte --------------------------------------------------------------------------
export const themeSchema = z.enum(["CLAIR", "SOMBRE", "AUTO"]);
export const paletteSchema = z.enum(["DEFAUT", "PROTANOPIE", "DEUTERANOPIE", "TRITANOPIE", "CONTRASTE_ELEVE"]);
export const discoveryKeySchema = z.enum(["SUJET", "PARTICIPER", "VOTE", "PROJET", "POINT_ACCORD", "TACHE"]);
export const preferencesResponseSchema = z.object({
  theme: themeSchema,
  palette: paletteSchema,
  bullesNouveautes: z.boolean(),
  bullesActions: z.boolean(),
  decouverteVue: z.array(discoveryKeySchema),
});
export type PreferencesResponse = z.infer<typeof preferencesResponseSchema>;
export const updatePreferencesBodySchema = z
  .object({ theme: themeSchema, palette: paletteSchema, bullesNouveautes: z.boolean(), bullesActions: z.boolean() })
  .partial();
export type UpdatePreferencesBody = z.infer<typeof updatePreferencesBodySchema>;

// --- Changement d'adresse e-mail -------------------------------------------------------------------------------------
export const requestEmailChangeBodySchema = z.object({ newEmail: z.string().trim().min(3).max(254) });
export type RequestEmailChangeBody = z.infer<typeof requestEmailChangeBodySchema>;
export const requestEmailChangeResponseSchema = z.object({
  /** Toujours la même réponse, que l'adresse soit libre ou déjà utilisée (pas d'énumération de comptes). */
  message: z.string(),
  expiresAt: z.string(),
});
export const confirmEmailChangeBodySchema = z.object({ code: z.string().trim().min(1).max(12) });
export type ConfirmEmailChangeBody = z.infer<typeof confirmEmailChangeBodySchema>;
export const confirmEmailChangeResponseSchema = z.object({ email: z.string() });

// --- Mes donnees : export (R-1330 a R-1332) ---------------------------------------------------------------------------
export const exportStatusResponseSchema = z.object({
  state: z.enum(["AUCUNE", "DEMANDEE", "EN_PREPARATION", "PRETE", "EXPIREE", "REVOQUEE", "ECHEC"]),
  id: z.string().nullable(),
  requestedAt: z.string().nullable(),
  /** Échéance du lien (7 jours après la demande), seulement quand le fichier est prêt. */
  expiresAt: z.string().nullable(),
  downloadsLeft: z.number().int().nullable(),
});
export type ExportStatusResponse = z.infer<typeof exportStatusResponseSchema>;

// --- Suppression du compte (R-1335, R-1336) ----------------------------------------------------------------------------
export const deletionStatusSchema = z.object({
  requestedAt: z.string(),
  /** Date de la suppression définitive (30 jours après la demande). */
  scheduledFor: z.string(),
});
export const deletionStatusResponseSchema = z.object({ suppression: deletionStatusSchema.nullable() });
export type DeletionStatusResponse = z.infer<typeof deletionStatusResponseSchema>;
/** L'adresse e-mail retapée ou le mot SUPPRIMER. */
/** Tranche 17 : réponse 409 LAST_ADMIN de la suppression de compte, avec les groupes bloquants (additif : `groups` est en plus de `error` et `message`). */
export const lastAdminErrorResponseSchema = z.object({
  error: z.string(),
  message: z.string(),
  groups: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type LastAdminErrorResponse = z.infer<typeof lastAdminErrorResponseSchema>;

export const requestDeletionBodySchema = z.object({ confirmation: z.string().trim().min(1).max(254) });
export type RequestDeletionBody = z.infer<typeof requestDeletionBodySchema>;

// --- Decouverte : etapes du createur d'un groupe (B.5, R-1725) -----------------------------------------------------------
export const creatorStepsResponseSchema = z.object({
  visible: z.boolean(),
  steps: z.array(z.object({ key: z.enum(["INVITER", "PROJET", "ANNONCE", "REGLAGES"]), label: z.string(), done: z.boolean(), href: z.string() })),
});
export type CreatorStepsResponse = z.infer<typeof creatorStepsResponseSchema>;
