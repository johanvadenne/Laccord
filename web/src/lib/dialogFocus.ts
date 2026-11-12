/** Aides de focus de la boîte de dialogue (`Dialog.svelte`), pures et testées. */

const TABBABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type=hidden])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "summary",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/** Éléments atteignables à la tabulation dans `root`, dans l'ordre du document (hors masqués et hors contenu d'un `<details>` fermé). */
export function tabbableIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TABBABLE)).filter((el) => {
    if (el.closest("[hidden],[inert]")) return false;
    const details = el.closest("details");
    if (details && !details.open) {
      // Seul le résumé d'un `<details>` fermé reste atteignable.
      return el.tagName === "SUMMARY" && el.parentElement === details;
    }
    return true;
  });
}

/** Premier champ de saisie utilisable (hors masqué), `null` s'il n'y en a pas. */
export function firstField(root: HTMLElement): HTMLElement | null {
  const field = Array.from(root.querySelectorAll<HTMLElement>("input:not([type=hidden]):not([disabled]):not([type=radio]):not([type=checkbox]), textarea:not([disabled]), select:not([disabled])")).find(
    (el) => !el.closest("[hidden],[inert]") && (!el.closest("details") || el.closest("details")?.open),
  );
  return field ?? null;
}

/** Indice du prochain élément quand la tabulation boucle (Maj+Tab depuis le premier -> dernier ; Tab depuis le dernier -> premier). */
export function nextFocusIndex(current: number, length: number, backwards: boolean): number {
  if (length <= 0) return -1;
  if (current < 0) return backwards ? length - 1 : 0;
  if (backwards) return current === 0 ? length - 1 : current - 1;
  return current === length - 1 ? 0 : current + 1;
}

/**
 * Après une erreur de validation : le focus va sur le PREMIER champ fautif (`aria-invalid="true"`) ; sans champ désigné, sur l'alerte
 * (focalisable par programmation). Le message reste relié au champ par `aria-describedby`, donc il est lu avec lui.
 */
export function focusFirstError(root: ParentNode): boolean {
  const doc: Document = (root as Node).ownerDocument ?? (root as Document);
  // Le focus n'est « revendiqué » que s'il a eu lieu : un champ caché (<details> fermé) ou non focalisable (fieldset) est ignoré.
  const take = (el: HTMLElement): boolean => {
    el.focus();
    return doc.activeElement === el;
  };
  for (const field of Array.from(root.querySelectorAll<HTMLElement>('[aria-invalid="true"]'))) {
    if (take(field)) return true;
  }
  for (const alert of Array.from(root.querySelectorAll<HTMLElement>('[role="alert"]'))) {
    if ((alert.textContent ?? "").trim() === "") continue;
    alert.setAttribute("tabindex", "-1");
    if (take(alert)) return true;
  }
  return false;
}

/**
 * Place le focus sur le contenu de la page courante (son `h1`, sinon `#contenu`). À appeler une fois la navigation terminée :
 * SvelteKit remet le focus sur `<body>` à la fin d'une navigation, donc un focus posé avant serait perdu.
 */
export function focusPageContent(doc: Document = document): boolean {
  const heading = doc.querySelector<HTMLElement>("main h1");
  const target = heading ?? doc.getElementById("contenu");
  if (!target) return false;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus();
  return doc.activeElement === target;
}

/**
 * Focus sur la confirmation `id` (message d'état focalisable) APRÈS une navigation : SvelteKit remet le focus sur <body> à la fin de la
 * navigation, donc on attend le rendu puis un tour de boucle. Sans confirmation lisible, repli sur le titre de la page (jamais <body>).
 */
export async function focusNoticeAfterNavigation(id: string, doc: Document = document): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  const box = doc.getElementById(id);
  if (box && (box.textContent ?? "").trim() !== "") {
    box.focus();
    if (doc.activeElement === box) return;
  }
  focusPageContent(doc);
}
