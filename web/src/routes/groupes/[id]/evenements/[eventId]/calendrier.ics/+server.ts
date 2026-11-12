import { error } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { isValidId } from "$lib/server/apiPath";

/**
 * « Ajouter à mon agenda » : relaie le fichier `.ics` de l'API (session transmise par le serveur web). Aucun effet de
 * bord : un GET sans état. Les en-têtes sont posés ici (type, pièce jointe, pas de cache, pas de détection de type).
 */
export const GET: RequestHandler = async (event) => {
  const { id, eventId } = event.params;
  if (!isValidId(id) || !isValidId(eventId)) error(404, { message: "Cet événement est introuvable." });
  // Un événement d'un autre groupe ne se télécharge pas sous l'adresse de celui-ci (même règle que la page).
  try {
    const evenement = await api.getEvent(event, eventId);
    if (evenement.groupId !== id) error(404, { message: "Cet événement est introuvable." });
  } catch (err) {
    if (err instanceof ApiError && (err.status === 403 || err.status === 404)) error(404, { message: "Cet événement est introuvable, ou vous n'y avez pas accès." });
    throw err;
  }
  const response = await api.fetchEventIcs(event, eventId);
  if (response.status === 401) error(401, { message: "Connectez-vous pour télécharger ce fichier." });
  if (response.status === 403 || response.status === 404) error(404, { message: "Cet événement est introuvable, ou vous n'y avez pas accès." });
  if (response.status === 409) error(409, { message: "Seul un événement publié peut être ajouté à un agenda." });
  if (!response.ok) error(502, { message: "Le fichier de calendrier n'a pas pu être généré. Réessayez dans un instant." });
  const content = await response.text();
  // Nom de fichier : celui de l'API (ASCII déjà assaini), revérifié ici avant d'être recopié dans un en-tête.
  const disposition = response.headers.get("content-disposition") ?? "";
  const match = /filename="([a-z0-9-]{1,48}\.ics)"/.exec(disposition);
  const filename = match?.[1] ?? "evenement.ics";
  return new Response(content, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
