<script lang="ts">
	import { GROUP_TABS, groupTabHref, tabAccessibleName, type GroupTab } from "$lib/groupTab";

	/**
	 * Onglets du groupe en navigation par liens (RGAA : motif accepté, avec `aria-current`) : chaque onglet est une vraie adresse
	 * (`?onglet=`), choisie côté serveur, donc utilisable sans JavaScript, au clavier (Tab, Entrée) et annoncée avec l'onglet actif.
	 * L'onglet actif n'est jamais signalé par la couleur seule : gras + trait de 3 px. Le compteur de demandes (administrateur seulement,
	 * `requests` > 0) est lu dans le nom : « Membres, 2 demandes ».
	 */
	let { groupId, active, requests = 0 }: { groupId: string; active: GroupTab; requests?: number } = $props();
</script>

<nav class="tabs" aria-label="Sections du groupe">
	<ul>
		{#each GROUP_TABS as tab (tab.key)}
			{@const on = active === tab.key}
			<li>
				<a
					href={groupTabHref(groupId, tab.key)}
					aria-current={on ? "page" : undefined}
					aria-label={tab.key === "membres" && requests > 0 ? tabAccessibleName(tab.label, requests) : undefined}
					class:active={on}
					data-sveltekit-noscroll
					data-sveltekit-keepfocus
				>
					{tab.label}{#if tab.key === "membres" && requests > 0}<span class="count" aria-hidden="true">{requests}</span>{/if}
				</a>
			</li>
		{/each}
	</ul>
</nav>

<style>
	.tabs {
		margin: 0 0 var(--space-3);
		border-bottom: 2px solid var(--color-border);
	}

	ul {
		display: flex;
		justify-content: space-between;
		flex-wrap: wrap;
		list-style: none;
		margin: 0;
		padding: 3px 3px 0;
	}

	a {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		min-height: 48px;
		min-width: 44px;
		padding: 0 0.9rem;
		margin-bottom: -2px;
		border-bottom: 3px solid transparent;
		color: var(--color-ink-soft);
		font-weight: 600;
		text-decoration: none;
		overflow-wrap: break-word;
	}

	a:hover {
		background: var(--color-sunken);
	}

	a:focus-visible {
		outline-offset: -3px;
	}

	a.active {
		color: var(--color-accent-dark);
		border-bottom-color: var(--color-accent);
		font-weight: 800;
	}

	@media (max-width: 30rem) {
		a {
			padding: 0 0.5rem;
			font-size: var(--text-small);
		}
	}

	.count {
		min-width: 1.5rem;
		padding: 0 0.5rem;
		border-radius: var(--radius-pill);
		background: var(--color-action);
		color: var(--color-bubble-ink);
		font-size: var(--text-chip);
		font-weight: 700;
		text-align: center;
	}
</style>
