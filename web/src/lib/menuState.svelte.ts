/**
 * Menu ouvert de la barre haute (un seul à la fois). État purement client : il n'est lu que dans des gestionnaires d'événements et des effets
 * (jamais pendant le rendu serveur), donc un processus Node qui dessert plusieurs personnes n'en partage rien.
 */
export const menuState = $state<{ open: string | null }>({ open: null });
