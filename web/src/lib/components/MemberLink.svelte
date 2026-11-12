<script lang="ts">
	/**
	 * Nom d'un membre, cliquable vers sa fiche (doc/fiche-membre-et-decouverte.md A.1). Jamais de lien pour :
	 *  - un auteur anonyme (« Membre anonyme », « Membre 3 », « Un membre ») : l'appelant ne fournit alors aucun `userId` ;
	 *  - un ancien membre, une demande en attente ou un compte supprimé (« Ancien membre ») : l'API indique `linkable: false`.
	 */
	let {
		groupId,
		userId,
		label,
		members = [],
		suffix = "",
		list = false,
	}: {
		groupId: string;
		userId: string | null | undefined;
		label: string;
		/** Réponse de GET /groups/:id/members/names (`linkable`). Sans elle, aucun lien. */
		members?: Array<{ userId: string; linkable?: boolean }>;
		suffix?: string;
		/** Lien d'une LISTE (responsables, auteurs, membres) : cible de 44 px au moins (la zone, pas seulement le texte). Dans une phrase : lien en ligne, exempté (WCAG 2.5.8). */
		list?: boolean;
	} = $props();

	const ID = /^[A-Za-z0-9_-]{1,64}$/;
	const linkable = $derived(Boolean(userId) && ID.test(userId ?? "") && ID.test(groupId) && members.some((m) => m.userId === userId && m.linkable === true));
</script>

{#if linkable}
	<a class="member-link" class:list href={`/groupes/${encodeURIComponent(groupId)}/membres/${encodeURIComponent(userId ?? "")}`}>{label}<span class="visually-hidden"> (ouvrir la fiche)</span></a>{suffix}
{:else}
	{label}{suffix}
{/if}

<style>
	.member-link {
		color: var(--color-accent-dark);
		text-decoration: underline;
		text-underline-offset: 0.15em;
		display: inline-flex;
		align-items: center;
		/* Cible tactile >= 44 px sans agrandir la ligne de texte (WCAG 2.5.8) : zone cliquable étendue par un pseudo-élément. */
		position: relative;
		min-height: 24px;
	}
	.member-link.list {
		min-height: 44px;
	}
	.member-link::after {
		content: "";
		position: absolute;
		inset: -10px -4px;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
