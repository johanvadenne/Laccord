/**
 * Tronque un texte pour l'utiliser comme libellé de lien compact (ex. "Voir
 * la contribution : ..."), tout en gardant un intitulé distinct par élément
 * (revue a11y : plusieurs liens avec le même intitulé générique sont
 * incompréhensibles hors contexte pour un lecteur d'écran en mode "liste de
 * liens").
 */
export function truncateForLinkLabel(text: string, maxLength = 48): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
}
