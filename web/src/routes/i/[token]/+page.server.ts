import { fail } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { isRequestableResponse, RESPONSE_LABELS } from "$lib/events";
import { parsePollAnswer } from "$lib/server/pollAnswerForm";
import { publicApi } from "$lib/server/publicApi";
import { failPublic, throwPublic } from "$lib/server/publicErrors";

/**
 * Réponse à une invitation personnelle, SANS compte (tranche 12). Le jeton de l'URL est la seule clé : il est transmis à l'API
 * dans un en-tête (jamais journalisé), et un jeton inconnu / expiré / remplacé / révoqué donne la MÊME page neutre (404).
 */
export const load: PageServerLoad = async (event) => {
  try {
    const invitation = await publicApi.getInvitation(event, event.params.token);
    return { invitation, token: event.params.token, now: new Date().toISOString() };
  } catch (err) {
    return throwPublic(event, err);
  }
};

export const actions: Actions = {
  // Événement : champs `reponse` (+ `personnes`). Sondage : `choix` ou `valeur_<option>` (même lecture que pour un membre).
  repondre: async (event) => {
    const form = await event.request.formData();
    let body;
    let confirmation: string;
    if (form.has("reponse")) {
      const reponse = form.get("reponse");
      if (!isRequestableResponse(reponse)) return fail(400, { scope: "reponse" as const, error: "Choisissez « Je viens », « Peut-être » ou « Je ne viens pas »." });
      const raw = form.get("personnes");
      const text = typeof raw === "string" ? raw.trim() : "";
      const personnes = text === "" ? 1 : Number(text);
      if (!Number.isInteger(personnes) || personnes < 1 || personnes > 20) {
        return fail(400, { scope: "reponse" as const, error: "Le nombre de personnes doit être un nombre entier compris entre 1 et 20." });
      }
      body = { evenement: { reponse, personnes } };
      confirmation = `Réponse enregistrée : ${RESPONSE_LABELS[reponse]}${reponse === "NE_VIENT_PAS" ? "" : ` (${personnes} ${personnes > 1 ? "personnes" : "personne"})`}. Vous pouvez la modifier avec ce même lien jusqu'au début de l'événement.`;
    } else {
      const parsed = parsePollAnswer(form);
      if (!parsed.ok) return fail(400, { scope: "reponse" as const, error: parsed.error });
      body = { sondage: parsed.reponses };
      confirmation = "";
    }
    try {
      const result = await publicApi.respond(event, event.params.token, body);
      if (result.sondage) {
        confirmation = result.sondage.anonyme
          ? "Réponse enregistrée. Elle reste anonyme : elle est chiffrée, puis mise sous scellé à la fin du sondage, sans lien avec votre adresse. Vous pouvez la modifier avec ce même lien jusqu'à la fin du sondage."
          : "Réponse enregistrée. Vous pouvez la modifier avec ce même lien jusqu'à la fin du sondage.";
      }
      return { scope: "reponse" as const, message: confirmation };
    } catch (err) {
      return failPublic(event, err, "reponse");
    }
  },
};
