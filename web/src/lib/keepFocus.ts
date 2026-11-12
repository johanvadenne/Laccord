import type { SubmitFunction } from "@sveltejs/kit";
import { tick } from "svelte";

/**
 * `use:enhance` qui conserve le focus sur le bouton qui vient de soumettre le formulaire.
 *
 * Après une action réussie, SvelteKit remet le focus sur `<body>` (comme après une navigation) : un utilisateur au
 * clavier ou avec un lecteur d'écran perd alors sa position dans la page. Pour une action qui reste sur la même page
 * (« J'ai lu », épingler / désépingler) on rend le focus au bouton, s'il est toujours dans la page.
 *
 * Si le bouton n'est plus dans la page, le focus passe à l'élément marqué `data-focus-fallback` (région de résultat).
 *
 * Usage : `<form method="post" use:enhance={keepFocus}>`.
 */
export const keepFocus: SubmitFunction = ({ formElement, submitter }) => {
  const target = submitter instanceof HTMLElement ? submitter : formElement.querySelector<HTMLElement>("button[type=submit], button:not([type])");
  return async ({ update }) => {
    // `reset: false` : la saisie d'un formulaire n'est jamais effacée par une action de cette famille.
    await update({ reset: false });
    await tick();
    if (target?.isConnected) target.focus({ preventScroll: true });
    // Le bouton a disparu avec l'action (annuler, valider) : le focus va sur le message de résultat, s'il y en a un.
    else document.querySelector<HTMLElement>("[data-focus-fallback]")?.focus({ preventScroll: true });
  };
};
