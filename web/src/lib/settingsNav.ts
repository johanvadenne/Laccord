/** Sections de l'écran Paramètres (doc/parametres-utilisateur.md §1), dans l'ordre d'affichage. */
export interface SettingsSection {
  key: string;
  label: string;
  href: string;
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { key: "profil", label: "Profil", href: "/parametres" },
  { key: "connexion", label: "Connexion", href: "/parametres/connexion" },
  { key: "notifications", label: "Notifications", href: "/parametres/notifications" },
  { key: "affichage", label: "Affichage", href: "/parametres/affichage" },
  { key: "securite", label: "Sécurité", href: "/parametres/appareils" },
  { key: "donnees", label: "Mes données", href: "/parametres/donnees" },
  { key: "aide", label: "Aide", href: "/parametres/aide" },
  { key: "a-propos", label: "À propos", href: "/parametres/a-propos" },
];

/** Section courante d'après le chemin (la suppression de compte appartient à « Mes données »). */
export function currentSection(pathname: string): string | null {
  if (pathname === "/parametres") return "profil";
  const match = /^\/parametres\/([^/]+)/.exec(pathname);
  if (!match) return null;
  const segment = match[1];
  return SETTINGS_SECTIONS.find((s) => s.href === `/parametres/${segment}`)?.key ?? null;
}
