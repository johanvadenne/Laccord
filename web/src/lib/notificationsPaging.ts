export const NOTIFICATIONS_PAGE_SIZE = 100;

/** Décalage de la page suivante, ou `null` s'il ne reste rien après celle-ci. Sans total fiable, une page pleine fait supposer une suite. */
export function nextOffsetOf({ offset, shown, total }: { offset: number; shown: number; total: number | null }): number | null {
  const next = offset + NOTIFICATIONS_PAGE_SIZE;
  if (total !== null) return next < total ? next : null;
  return shown >= NOTIFICATIONS_PAGE_SIZE ? next : null;
}

