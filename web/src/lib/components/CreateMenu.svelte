<script module lang="ts">
	export interface CreateOption {
		label: string;
		href: string;
	}
</script>

<script lang="ts">
	import ActionMenu from "./ActionMenu.svelte";
	import Icon from "./Icon.svelte";

	/** Bouton « + » (fiche page groupe, section 7). R-360 : une seule option -> ouverture directe, sans menu intermédiaire. */
	let { options, id = "create-menu", label = "Créer" }: { options: CreateOption[]; id?: string; label?: string } = $props();
</script>

{#if options.length === 1}
	<a class="fab direct" href={options[0]?.href} aria-label={options[0]?.label}>
		<Icon name="plus" size={28} />
	</a>
{:else if options.length > 1}
	<div class="fab-wrap">
		<ActionMenu {id} {label} variant="fab" icon="plus">
			{#snippet children(close)}
				{#each options as option (option.href)}
					<a class="create-item" href={option.href} onclick={() => close()}>{option.label}</a>
				{/each}
			{/snippet}
		</ActionMenu>
	</div>
{/if}

<style>
	.fab,
	.fab-wrap {
		position: fixed;
		right: max(1.25rem, calc((100vw - 720px) / 2 + 1rem));
		bottom: 1.5rem;
		z-index: 20;
	}

	.fab {
		width: 56px;
		height: 56px;
		border-radius: 50%;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		text-decoration: none;
		box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
	}

	.fab:hover {
		background: var(--color-accent-dark);
	}

	.create-item {
		display: flex;
		align-items: center;
		min-height: 44px;
		padding: 0.5rem 0.75rem;
		color: var(--color-ink);
		text-decoration: none;
		border-radius: var(--radius-button);
	}

	.create-item:hover,
	.create-item:focus-visible {
		background: var(--color-sunken);
	}
</style>
