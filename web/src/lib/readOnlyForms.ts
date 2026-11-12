/**
 * Projet clos (R-320) : neutralise les formulaires de CONTRIBUTION et de VOTE d'une zone, mais laisse
 * fonctionner ce que l'API autorise volontairement sur un projet clos :
 *  - les formulaires de lecture (`method="get"` : recherche, filtres) ;
 *  - signaler un contenu et masquer un commentaire de vote (protection des personnes, voir `permissions.ts`).
 * Un `<fieldset disabled>` global désactivait aussi ces derniers : il ne permet pas d'exception par formulaire.
 *
 * Utilisé comme action Svelte (`use:readOnlyForms`). Les contrôles ajoutés plus tard (rendu conditionnel,
 * mise à jour en direct) sont désactivés à leur apparition via un `MutationObserver`.
 */
export const ALLOWED_ACTIONS_WHEN_CLOSED: readonly string[] = ["signalerArgument", "signalerProbleme", "masquerCommentaire"];

export function isAllowedWhenClosed(form: HTMLFormElement): boolean {
  if ((form.getAttribute("method") ?? "get").toLowerCase() === "get") return true;
  const action = form.getAttribute("action") ?? "";
  const marker = action.indexOf("?/");
  if (marker < 0) return false;
  const name = action.slice(marker + 2).split(/[&#]/)[0] ?? "";
  return ALLOWED_ACTIONS_WHEN_CLOSED.includes(name);
}

export function disableContributionForms(root: ParentNode): void {
  for (const form of Array.from(root.querySelectorAll("form"))) {
    if (isAllowedWhenClosed(form)) continue;
    for (const control of Array.from(form.elements)) {
      if (control instanceof HTMLInputElement || control instanceof HTMLButtonElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
        if (!control.disabled) control.disabled = true;
      }
    }
  }
}

export function readOnlyForms(node: HTMLElement): { destroy(): void } {
  disableContributionForms(node);
  const observer = new MutationObserver(() => disableContributionForms(node));
  observer.observe(node, { childList: true, subtree: true });
  return { destroy: () => observer.disconnect() };
}
