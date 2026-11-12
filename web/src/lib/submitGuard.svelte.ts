import type { SubmitFunction } from "@sveltejs/kit";
import { tick } from "svelte";

/**
 * Garde contre la double soumission d'un formulaire amélioré (`use:enhance`). Tant qu'un envoi est en cours, un second envoi (double clic,
 * Entrée répétée) est annulé AVANT de partir : un double clic sur « Créer le groupe » ne crée qu'un groupe. `pending` sert à désactiver le
 * bouton (`aria-disabled`). La garde se libère à la fin du traitement du résultat, à l'annulation, ou si l'envoi est interrompu.
 *
 * Sans JavaScript, rien de tout cela n'existe : le formulaire natif part une fois par chargement de page.
 */
export function createSubmitGuard() {
  let pending = $state(false);

  return {
    get pending() {
      return pending;
    },
    /** Enveloppe la fonction d'envoi de la page ou de la boîte (facultative : sans elle, le comportement par défaut de SvelteKit). */
    wrap(inner?: SubmitFunction, options: { keepFocus?: boolean } = {}): SubmitFunction {
      return async (input) => {
        if (pending) {
          input.cancel();
          return;
        }
        pending = true;
        const release = () => {
          pending = false;
        };
        input.controller.signal.addEventListener("abort", release, { once: true });
        let after: Awaited<ReturnType<SubmitFunction>>;
        try {
          after = await inner?.({
            ...input,
            cancel: () => {
              release();
              input.cancel();
            },
          });
        } catch (error) {
          release();
          throw error;
        }
        const submitter = input.submitter;
        return async (result) => {
          try {
            if (after) await after(result);
            else await result.update();
            // SvelteKit remet le focus sur <body> après une action réussie : un bouton à bascule (D'accord, avis) le reprend.
            if (options.keepFocus && submitter) {
              await tick();
              if (submitter.isConnected) submitter.focus();
            }
          } finally {
            release();
          }
        };
      };
    },
  };
}
