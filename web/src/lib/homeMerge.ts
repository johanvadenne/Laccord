import type { HomeGroupResponse } from "@laccord/api/contract";

export interface HomeMergeResult {
  /** Blocs affichés : l'ordre actuel est conservé, le contenu est celui des données fraîches. */
  items: HomeGroupResponse[];
  /** `true` si l'ordre (ou la liste) des groupes diffère des données fraîches : à appliquer au retour sur l'écran. */
  orderChanged: boolean;
}

/**
 * R-222 : « pour éviter que les blocs bougent sous le doigt de l'utilisateur,
 * un changement d'ordre en temps réel n'est appliqué qu'au retour sur l'écran
 * ou après un rafraîchissement. Une mise à jour du contenu d'un bloc (ligne
 * d'information, bulle) reste immédiate. »
 *
 * - le contenu des blocs déjà affichés est remplacé par les données fraîches ;
 * - l'ordre affiché ne change jamais ici ; un groupe nouveau n'est pas inséré,
 *   un groupe disparu n'est pas retiré : `orderChanged` le signale seulement.
 */
export function mergeHomeUpdate(current: HomeGroupResponse[], fresh: HomeGroupResponse[]): HomeMergeResult {
  const freshById = new Map(fresh.map((g) => [g.groupId, g]));
  const items = current.map((g) => freshById.get(g.groupId) ?? g);

  const currentIds = current.map((g) => g.groupId);
  const freshIds = fresh.map((g) => g.groupId);
  const sameMembers = currentIds.length === freshIds.length && currentIds.every((id) => freshById.has(id));
  const sameOrder = sameMembers && currentIds.every((id, index) => freshIds[index] === id);
  return { items, orderChanged: !sameOrder };
}

/** Égalité champ par champ de deux blocs (sans sérialisation JSON). */
export function sameGroup(a: HomeGroupResponse, b: HomeGroupResponse): boolean {
  return (
    a.groupId === b.groupId &&
    a.name === b.name &&
    a.type === b.type &&
    a.role === b.role &&
    a.status === b.status &&
    a.epingle === b.epingle &&
    a.positionEpingle === b.positionEpingle &&
    a.nouveautes === b.nouveautes &&
    a.actionsAttendues === b.actionsAttendues &&
    a.indicateur.type === b.indicateur.type &&
    a.indicateur.compte === b.indicateur.compte &&
    a.indicateur.affichage === b.indicateur.affichage &&
    a.indicateur.texte === b.indicateur.texte &&
    a.ligneInfo.type === b.ligneInfo.type &&
    a.ligneInfo.texte === b.ligneInfo.texte &&
    a.ligneInfo.echeance === b.ligneInfo.echeance &&
    a.derniereActiviteAt === b.derniereActiviteAt
  );
}

/**
 * Faut-il annoncer « liste mise à jour » ? Seulement si ce que l'utilisateur
 * voit a changé : un simple décalage de `derniereActiviteAt` (information de
 * tri, invisible) ne mérite pas une annonce.
 */
export function hasMeaningfulChange(before: HomeGroupResponse[], after: HomeGroupResponse[]): boolean {
  if (before.length !== after.length) return true;
  return before.some((group, index) => {
    const next = after[index];
    return !next || !sameGroup({ ...group, derniereActiviteAt: null }, { ...next, derniereActiviteAt: null });
  });
}
