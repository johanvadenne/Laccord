<script lang="ts">
	import type { Snippet } from "svelte";
	import { page } from "$app/state";
	import { currentSection, SETTINGS_SECTIONS } from "$lib/settingsNav";

	let { children }: { children: Snippet } = $props();
	const current = $derived(currentSection(page.url.pathname));
</script>

<nav class="settings-nav" aria-label="Sections des paramètres">
	<ul>
		{#each SETTINGS_SECTIONS as section (section.key)}
			<li>
				<a href={section.href} aria-current={current === section.key ? "page" : undefined}>{section.label}</a>
			</li>
		{/each}
	</ul>
</nav>

<div class="settings-content">
	{@render children()}
</div>

<style>
	.settings-nav ul {
		list-style: none;
		margin: 0 0 1.25rem;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.settings-nav a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 0.85rem;
		border: 1px solid var(--color-border);
		border-radius: 8px;
		background: var(--color-surface);
		color: var(--color-ink);
		text-decoration: none;
		font-weight: 600;
	}
	.settings-nav a:hover {
		background: var(--color-tint);
	}
	/* Section courante : fond plein, contour épais et texte « page courante » pour les lecteurs d'écran (aria-current) : jamais la couleur seule. */
	.settings-nav a[aria-current="page"] {
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border-color: var(--color-accent-dark);
		border-bottom-width: 4px;
	}
</style>
