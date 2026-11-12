<script lang="ts">
	import type { PollDetailResponse, PollResultsResponse } from "@laccord/api/contract";
	import { answerTotalText, bestDateText, hiddenReasonText, optionText, VALUE_LABELS } from "$lib/polls";
	import { plural } from "$lib/events";
	import Icon from "./Icon.svelte";

	// Résultats d'un sondage (fiche « Résultats ») : la réponse d'abord (une phrase), puis des barres HORIZONTALES dont le
	// nombre de personnes et le pourcentage sont ÉCRITS à côté (jamais seulement une longueur ou une couleur). Pour un sondage
	// de dates, un vrai tableau donne Oui / Si besoin / Non par date et la meilleure date est mise en évidence EN TEXTE.
	// Quand les résultats ne sont pas (encore) visibles, aucun nombre n'est affiché : l'API n'en a envoyé aucun.
	let {
		sondage,
		resultats,
		now,
	}: { sondage: PollDetailResponse; resultats: PollResultsResponse; now: Date } = $props();

	const view = $derived(resultats.resultats);
	const optionById = $derived(new Map(sondage.options.map((o) => [o.id, o])));
	const label = (id: string) => {
		const o = optionById.get(id);
		return o ? optionText(o, now) : "Réponse";
	};
	const bestLabels = $derived((view?.meilleuresOptions ?? []).map(label));
	const bestLine = $derived(sondage.format === "DATES" ? bestDateText(bestLabels) : null);
	const leaders = $derived(new Set(view?.enTete ?? []));
</script>

<section class="resultats" aria-labelledby="h-resultats" data-visible={resultats.visible}>
	<h2 id="h-resultats">Résultats</h2>

	{#if !resultats.visible && resultats.raison}
		<p class="hidden-note" data-testid="resultats-masques">
			<Icon name="lock" size={16} />
			<span>{hiddenReasonText(resultats.raison, resultats.seuilAnonymeMin)}</span>
		</p>
		{#if resultats.participantCount !== null}
			<p class="count">{answerTotalText(resultats.participantCount)}</p>
		{/if}
	{:else if view}
		<p class="count" data-testid="resultats-total">{answerTotalText(view.repondants)}</p>
		{#if bestLine}
			<p class="best" data-testid="meilleure-date"><Icon name="check" size={16} /> <strong>{bestLine}</strong></p>
		{/if}

		{#if sondage.format === "CHOIX"}
			{#if sondage.multiple}
				<p class="hint">Chacun pouvait choisir plusieurs réponses : le total des pourcentages peut dépasser 100 %.</p>
			{/if}
			<ul class="bars" aria-label="Résultats par réponse">
				{#each view.options as option (option.optionId)}
					<li class:leader={leaders.has(option.optionId)}>
						<p class="line">
							<span class="name" data-ugc>{label(option.optionId)}</span>
							<span class="value">{option.nombre} {plural(option.nombre, "personne", "personnes")}, {option.pourcentage} %</span>
						</p>
						{#if leaders.has(option.optionId)}<p class="tag">En tête</p>{/if}
						<div class="track" aria-hidden="true"><div class="fill" style:width="{option.pourcentage}%"></div></div>
					</li>
				{/each}
			</ul>
		{:else}
			<!-- svelte-ignore a11y_no_noninteractive_tabindex : zone défilante focalisable pour le clavier (WCAG 2.1.1) -->
			<div class="table-scroll" role="region" aria-label="Tableau des résultats par date" tabindex="0">
			<table class="dates">
				<caption>Réponses pour chaque date (Oui, Si besoin, Non), dans l'ordre proposé</caption>
				<thead>
					<tr>
						<th scope="col">Date</th>
						<th scope="col">{VALUE_LABELS.OUI}</th>
						<th scope="col">{VALUE_LABELS.SI_BESOIN}</th>
						<th scope="col">{VALUE_LABELS.NON}</th>
					</tr>
				</thead>
				<tbody>
					{#each view.options as option (option.optionId)}
						<tr class:best-row={option.meilleure}>
							<th scope="row">
								{label(option.optionId)}
								{#if option.meilleure}<span class="tag best-tag">Meilleure date</span>{/if}
								<!-- Repère visuel seulement : les nombres et pourcentages sont dans les cellules du tableau. -->
								<div class="track stacked" aria-hidden="true">
									<div class="fill yes" style:width="{view.repondants ? (option.nombre * 100) / view.repondants : 0}%"></div>
									<div class="fill maybe" style:width="{view.repondants ? (option.siBesoin * 100) / view.repondants : 0}%"></div>
								</div>
							</th>
							<td>{option.nombre} <span class="pct">({option.pourcentage} %)</span></td>
							<td>{option.siBesoin} <span class="pct">({option.pourcentageSiBesoin} %)</span></td>
							<td>{option.non}</td>
						</tr>
					{/each}
				</tbody>
			</table>
			</div>
			<p class="hint">Meilleure date : celle qui a le plus de « Oui », puis le plus de « Si besoin ».</p>
		{/if}
	{/if}

</section>

<style>
	.resultats {
		margin: 1.25rem 0;
		overflow-wrap: break-word;
	}

	h2 {
		font-size: 1.15rem;
		margin: 0 0 0.5rem;
	}

	.count {
		font-weight: 700;
		margin: 0.25rem 0 0.5rem;
	}

	.hidden-note {
		display: flex;
		gap: 0.4rem;
		align-items: flex-start;
		border: 1px solid var(--color-border);
		border-left: 4px solid var(--color-ink-soft);
		border-radius: 8px;
		background: var(--color-surface);
		padding: 0.6rem 0.9rem;
		margin: 0.25rem 0;
	}

	.best {
		display: flex;
		gap: 0.4rem;
		align-items: center;
		border: 2px solid var(--color-accent);
		border-radius: 8px;
		background: var(--color-tint);
		padding: 0.4rem 0.8rem;
		margin: 0.25rem 0 0.75rem;
	}

	.hint {
		color: var(--color-ink-soft);
		margin: 0.25rem 0 0.5rem;
	}

	.bars {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.7rem;
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.25rem 1rem;
		margin: 0 0 0.2rem;
	}

	.name {
		font-weight: 700;
		min-width: 0;
	}

	.value {
		font-variant-numeric: tabular-nums;
	}

	.tag {
		display: inline-block;
		font-size: 0.85rem;
		font-weight: 700;
		border: 2px solid var(--color-ink);
		border-radius: 6px;
		padding: 0 0.4rem;
		margin: 0 0 0.2rem;
	}

	.track {
		height: 14px;
		border-radius: 7px;
		border: 1px solid var(--color-ink-soft);
		background: var(--color-sunken);
		overflow: hidden;
		display: flex;
	}

	.fill {
		height: 100%;
		background: var(--color-accent);
		min-width: 0;
	}

	.leader .fill {
		background: var(--color-accent-dark);
	}

	.fill.yes {
		background: var(--color-accent-dark);
	}

	.fill.maybe {
		background: repeating-linear-gradient(45deg, #7a9a86, #7a9a86 4px, #b9cfc1 4px, #b9cfc1 8px);
	}

	.table-scroll {
		overflow-x: auto;
		max-width: 100%;
	}

	table.dates {
		width: 100%;
		border-collapse: collapse;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
	}

	caption {
		text-align: left;
		color: var(--color-ink-soft);
		padding: 0.25rem 0 0.4rem;
	}

	th,
	td {
		padding: 0.35rem 0.5rem;
		text-align: center;
		border-top: 1px solid var(--color-border);
	}

	thead th {
		border-top: none;
	}

	th[scope="row"] {
		text-align: left;
		font-weight: 600;
	}

	.best-row th,
	.best-row td {
		background: var(--color-tint);
	}

	.best-tag {
		margin-left: 0.4rem;
		margin-bottom: 0;
	}

	.pct {
		color: var(--color-ink-soft);
		font-size: 0.9em;
	}


</style>
