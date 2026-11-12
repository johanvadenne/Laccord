<script lang="ts">
	import type { AddRow, AddRowKey } from "$lib/addOptions";
	import Icon from "./Icon.svelte";

	/**
	 * Liste « Que voulez-vous ajouter ? » : lignes de 56 px au moins (icône, libellé, chevron). Ce sont de VRAIS liens (repli sans
	 * JavaScript) ; la boîte les intercepte avec `onselect` pour ouvrir le formulaire correspondant.
	 */
	let { rows, onselect }: { rows: AddRow[]; onselect?: (row: AddRow, event: MouseEvent) => void } = $props();

	const ICONS: Record<AddRowKey, "message" | "clipboard-check" | "megaphone" | "calendar" | "chart" | "users" | "user-check"> = {
		sujet: "message",
		projet: "clipboard-check",
		annonce: "megaphone",
		evenement: "calendar",
		sondage: "chart",
		groupe: "users",
		rejoindre: "user-check",
	};
</script>

<ul class="list">
	{#each rows as row (row.key)}
		<li>
			<a class="row" href={row.href} onclick={(event) => onselect?.(row, event)}>
				<span class="ico"><Icon name={ICONS[row.key]} size={22} /></span>
				<span class="label">{row.label}</span>
				<span class="chev"><Icon name="chevron-down" size={18} /></span>
			</a>
		</li>
	{/each}
</ul>

<style>
	.list {
		list-style: none;
		margin: 0;
		padding: 0;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		overflow: hidden;
		background: var(--color-surface);
	}

	li + li {
		border-top: 1px solid var(--color-border);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		color: var(--color-ink);
		text-decoration: none;
	}

	.row:hover {
		background: var(--color-sunken);
	}

	.row:focus-visible {
		outline-offset: -3px;
	}

	.ico {
		display: inline-flex;
		color: var(--color-accent-dark);
	}

	.label {
		flex: 1 1 6rem;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.chev {
		display: inline-flex;
		color: var(--color-ink-soft);
		transform: rotate(-90deg);
	}

	/* Texte à 200 % sur un écran étroit : le chevron décoratif et l'icône cèdent leur place au libellé (jamais de mot coupé). */
	@media (max-width: 14rem) {
		.chev,
		.ico {
			display: none;
		}
	}
</style>
