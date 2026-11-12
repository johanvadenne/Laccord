import { fail, redirect } from "@sveltejs/kit";
import type { Actions, PageServerLoad } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { nextOffsetOf } from "$lib/notificationsPaging";
import { sanitizeInternalPath } from "$lib/server/safeInternalPath";

const PAGE_SIZE = 100;

export const load: PageServerLoad = async (event) => {
  const { user } = await event.parent();
  if (!user) throw redirect(303, "/connexion");

  const groupId = event.url.searchParams.get("groupe") ?? undefined;

  // Pagination bornée (tranche 14) : une page de PAGE_SIZE notifications ; « plus anciennes » avance de PAGE_SIZE.
  const asked = Number(event.url.searchParams.get("depuis") ?? "0");
  const offset = Number.isInteger(asked) && asked > 0 && asked <= 100_000 ? asked : 0;
  const [{ days, total }, groups] = await Promise.all([api.listNotifications(event, groupId, { limit: PAGE_SIZE, offset }), api.listGroups(event)]);
  const shown = days.reduce((sum, d) => sum + d.notifications.length, 0);

  return {
    days,
    offset,
    // « Plus anciennes » seulement s'il en reste : le total vient de l'API (X-Total-Count), jamais un lien vers une page vide.
    nextOffset: nextOffsetOf({ offset, shown, total }),
    previousOffset: offset > 0 ? Math.max(0, offset - PAGE_SIZE) : null,
    groups: groups.map((g) => ({ id: g.id, name: g.name })),
    activeGroupId: groupId ?? null,
  };
};

export const actions: Actions = {
  // R-1602 : marque la notification comme lue, puis ouvre directement l'écran concerné.
  //
  // Sécurité : la cible de la redirection ne vient JAMAIS du champ caché
  // `lienUrl` soumis par le formulaire (entièrement sous contrôle du
  // client, donc un vecteur de redirection ouverte si on le réinjectait
  // tel quel dans `redirect()`). On utilise exclusivement le `lienUrl`
  // renvoyé par l'API dans la réponse authentifiée de `markNotificationRead`
  // (`toNotificationResponse`, api/src/routes/notifications.ts) ; le champ du
  // formulaire ne sert plus qu'à l'affichage optimiste avant soumission.
  ouvrir: async (event) => {
    const form = await event.request.formData();
    const notificationId = form.get("notificationId");
    if (typeof notificationId !== "string") {
      return fail(400, { error: "Requête invalide." });
    }
    let lienUrl = "/notifications";
    try {
      const notification = await api.markNotificationRead(event, notificationId);
      lienUrl = notification.lienUrl;
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      // Idempotent côté UI : même si elle est déjà lue ou introuvable, on
      // retombe sur le centre de notifications plutôt que de bloquer
      // l'utilisateur sur une erreur technique pour une action de navigation.
    }
    // Défense en profondeur même si `lienUrl` vient déjà de l'API : jamais
    // de redirection hors de l'application.
    throw redirect(303, sanitizeInternalPath(lienUrl, "/notifications"));
  },

  toutLire: async (event) => {
    const form = await event.request.formData();
    const groupId = form.get("groupId");
    await api.markAllNotificationsRead(event, typeof groupId === "string" && groupId.length > 0 ? groupId : undefined);
    return { allRead: true };
  },
};
