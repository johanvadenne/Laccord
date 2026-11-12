/** Types d'une ligne de liste d'onglet du groupe (`TabList.svelte`) : seuls les champs affichés, jamais de texte ni de données en plus. */
export type ChipIcon = "check" | "clock" | "alert" | "info" | "lock" | "megaphone" | "circle-check" | "minus" | "x";
export type Chip = { label: string; icon?: ChipIcon; tone?: "neutral" | "action" | "ok" | "warn" };
export type Row = { id: string; title: string; meta: string;
  /** Part de la ligne d'information écrite par un membre (lieu) : balisée data-ugc. */
  metaUgc?: string; href: string; chips?: Chip[]; heading?: string; highlight?: boolean };
