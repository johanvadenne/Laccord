<script module lang="ts">
	export interface TabItem {
		id: string;
		label: string;
		/** Nombre affiché à côté du libellé ; lu dans le nom de l'onglet (« Débat 9 »). */
		count?: number;
	}
</script>

<script lang="ts">
	import type { Snippet } from "svelte";

	/**
	 * Onglets (design-system.md §3) : `role="tablist"` / `tab` / `tabpanel`, flèches gauche et droite, Début / Fin, tabulation
	 * itinérante (un seul onglet dans l'ordre de tabulation). L'onglet actif n'est jamais signalé par la couleur seule : gras + trait de 3 px.
	 * Hauteur de 48 px. Les panneaux inactifs sont masqués (`hidden`).
	 */
	let {
		tabs,
		selected = $bindable(),
		label,
		idPrefix = "onglets",
		panel,
	}: {
		tabs: TabItem[];
		selected: string;
		/** Nom de la liste d'onglets (lecteurs d'écran). */
		label: string;
		idPrefix?: string;
		panel: Snippet<[string]>;
	} = $props();

	// Si `selected` ne correspond à aucun onglet, le premier est actif (jamais de liste sans onglet dans l'ordre de tabulation).
	const active = $derived(tabs.some((t) => t.id === selected) ? selected : (tabs[0]?.id ?? selected));

	const tabId = (id: string) => `${idPrefix}-tab-${id}`;
	const panelId = (id: string) => `${idPrefix}-panel-${id}`;
	let buttons = $state<Record<string, HTMLButtonElement | undefined>>({});

	function select(id: string, focus: boolean) {
		selected = id;
		if (focus) buttons[id]?.focus();
	}

	function onkeydown(event: KeyboardEvent, index: number) {
		let next = index;
		if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
		else if (event.key === "ArrowLeft") next = (index - 1 + tabs.length) % tabs.length;
		else if (event.key === "Home") next = 0;
		else if (event.key === "End") next = tabs.length - 1;
		else return;
		event.preventDefault();
		const target = tabs[next];
		if (target) select(target.id, true);
	}
</script>

<div class="tabs">
	<div class="tablist" role="tablist" aria-label={label}>
		{#each tabs as tab, index (tab.id)}
			<button
				bind:this={buttons[tab.id]}
				type="button"
				role="tab"
				id={tabId(tab.id)}
				class="tab"
				class:on={active === tab.id}
				aria-selected={active === tab.id}
				aria-controls={panelId(tab.id)}
				tabindex={active === tab.id ? 0 : -1}
				onclick={() => select(tab.id, false)}
				onkeydown={(event) => onkeydown(event, index)}
			>
				{tab.label}{#if tab.count !== undefined}<span class="count"> {tab.count}</span>{/if}
			</button>
		{/each}
	</div>
	{#each tabs as tab (tab.id)}
		<div role="tabpanel" id={panelId(tab.id)} aria-labelledby={tabId(tab.id)} class="tabpanel" hidden={active !== tab.id} tabindex="0">
			{#if active === tab.id}{@render panel(tab.id)}{/if}
		</div>
	{/each}
</div>

<style>
	.tablist {
		display: flex;
		/* Le défilement masque ce qui dépasse : marge pour que le contour de focus de 3 px ne soit pas rogné. */
		padding: 3px 3px 0;
		overflow-x: auto;
		border-bottom: 2px solid var(--color-border);
		scrollbar-width: thin;
	}

	.tab {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		min-height: 48px;
		min-width: 44px;
		padding: 0 0.9rem;
		white-space: nowrap;
		background: none;
		border: 0;
		border-bottom: 3px solid transparent;
		margin-bottom: -2px;
		font: inherit;
		font-weight: 600;
		color: var(--color-ink-soft);
		cursor: pointer;
	}

	.tab:focus-visible {
		outline-offset: -3px;
	}

	.tab:hover {
		background: var(--color-sunken);
	}

	.tab.on {
		color: var(--color-accent-dark);
		border-bottom-color: var(--color-accent);
		font-weight: 800;
	}

	.tab:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}

	.count {
		font-size: var(--text-chip);
		background: var(--color-sunken);
		color: var(--color-ink);
		border-radius: var(--radius-pill);
		padding: 0 0.5rem;
		min-width: 1.5rem;
		text-align: center;
	}

	.tabpanel {
		padding-top: var(--space-4);
	}
</style>
