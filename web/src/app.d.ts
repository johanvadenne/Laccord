// voir https://kit.svelte.dev/docs/types#app
import type { Crumb } from "$lib/breadcrumb";

// eslint-disable-next-line @typescript-eslint/no-namespace
declare global {
  namespace App {
    /** `unavailable` : l'API est injoignable (voir +error.svelte et hooks.server.ts). */
    interface Error {
      message: string;
      unavailable?: boolean;
      /** Membre suspendu : lien vers la page de ses sanctions, proposé par la page d'erreur. */
      sanctionsHref?: string;
      /** Page publique (tranche 12) : jeton indisponible, texte neutre identique pour tous les cas. */
      neutral?: boolean;
      /** Limite de débit : secondes à attendre. */
      retryAfter?: number;
    }
    /** Attributs de <html> (thème, palette) calculés par le load de la mise en page, injectés au rendu (aucun flash). */
    interface Locals {
      displayAttrs?: string;
    }
    /** `breadcrumb` : fil d'Ariane renvoyé par le `load` de la page, rendu par la mise en page (voir +layout.svelte). */
    interface PageData {
      breadcrumb?: Crumb[];
    }
    // interface PageState {}
    // interface Platform {}
  }
}

export {};
