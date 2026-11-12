<script lang="ts">
	import type { SujetStep } from "$lib/projectSections";

	let { step }: { step: SujetStep } = $props();
</script>

<!-- Mini frise d'étapes (●━●━◉──○) : l'étape en cours est mise en évidence ; le sens est porté par le texte, pas par la forme. -->
{#if step.current > 0}
	<span class="frise" role="img" aria-label="Étape {step.current} sur {step.total} : {step.label}">
		{#each Array.from({ length: step.total }, (_, i) => i + 1) as n (n)}
			<span class="dot" class:done={n < step.current} class:current={n === step.current}></span>
		{/each}
	</span>
{/if}

<style>
	.frise {
		display: inline-flex;
		align-items: center;
		gap: 0.2rem;
	}

	.dot {
		width: 0.55rem;
		height: 0.55rem;
		border-radius: 50%;
		border: 2px solid var(--color-muted-border);
		background: transparent;
	}

	.dot.done {
		background: var(--color-accent);
		border-color: var(--color-accent);
	}

	.dot.current {
		width: 0.85rem;
		height: 0.85rem;
		background: var(--color-accent-dark);
		border-color: var(--color-accent-dark);
		box-shadow: 0 0 0 3px var(--color-tint);
	}
</style>
