import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { api } from "$lib/server/api";
import { ApiError } from "$lib/server/apiClient";
import { contribData, readViewer } from "$lib/server/sujetContext";

// Réponse propre à la session : jamais mise en cache, et un cache intermédiaire ne doit pas la servir à un autre cookie.
const HEADERS = { "cache-control": "private, no-store", vary: "Cookie" } as const;

/**
 * Données JSON de la boîte « Que voulez-vous ajouter ? » d'un sujet (même URL que la page de repli : SvelteKit répond ici quand le navigateur
 * n'attend pas du HTML). Mêmes contrôles que la page ; lecture seule, rien n'est jamais créé ici.
 */
export const GET: RequestHandler = async (event) => {
  try {
    const me = await api.me(event);
    const viewer = await readViewer(event, me, event.params.sujetId);
    if (!viewer) return json({ view: "refus", message: "Ce sujet est introuvable, ou vous n'y avez pas accès." }, { headers: HEADERS });
    const data = await contribData(event, viewer);
    if (data.kinds.length === 0) {
      return json({ view: "refus", message: "Vous ne pouvez rien ajouter à ce sujet pour le moment." }, { headers: HEADERS });
    }
    return json(
      { view: "contrib", sujetId: viewer.sujet.id, rows: data.rows, selected: data.selected, anonymatMode: data.anonymatMode, members: data.members },
      { headers: HEADERS },
    );
  } catch (err) {
    if (err instanceof ApiError) return json({ error: err.code, message: err.message }, { status: err.status, headers: HEADERS });
    console.error("[sujets/ajouter] erreur inattendue", err instanceof Error ? err.message : "inconnue");
    return json({ error: "UNAVAILABLE", message: "Le serveur ne répond pas." }, { status: 502, headers: HEADERS });
  }
};
