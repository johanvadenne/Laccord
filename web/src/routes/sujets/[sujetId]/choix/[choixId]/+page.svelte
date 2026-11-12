<script lang="ts">
	import MemberLink from "$lib/components/MemberLink.svelte";
	import { untrack } from "svelte";
	import type { ActionData, PageData } from "./$types";
	import { CHOIX_STATUS_LABELS, formatDateFr } from "$lib/sujetLabels";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let memberNameById = $derived(new Map((data.memberNames ?? []).map((m) => [m.userId, m.name])));

	// R-25 : pas d'anonymisation — affiche le vrai nom de l'auteur.
	function authorLabel(authorUserId: string): string {
		if (authorUserId === data.userId) return "Vous";
		const name = memberNameById.get(authorUserId);
		return name ?? "Un membre du groupe";
	}

	let isSimpleVote = $derived((data.options?.length ?? 0) <= 2);

	// Même anti-pattern corrigé sur vote-final (commit 35df8db) : les radios/case
	// à cocher de ce formulaire sont re-votables jusqu'à l'échéance, donc dériver
	// `checked` directement de `data.results?.ownVote` (une prop serveur réactive)
	// peut annuler silencieusement un clic récent dès qu'un passage réactif survient
	// avant la fin de la soumission. On lie plutôt des variables locales
	// initialisées une seule fois (au montage) à partir du vote déjà enregistré,
	// via `bind:group`/`bind:checked`, qui ne réagissent qu'à l'interaction réelle.
	let simpleChoiceValue = $state<string>(
		untrack(() => {
			const ownVote = data.results?.ownVote;
			if (!ownVote) return "";
			if (ownVote.lesDeuxConvient) return "LES_DEUX";
			if (ownVote.aucuneConvient) return "AUCUNE";
			return ownVote.optionIds[0] ?? "";
		}),
	);

	let approvedOptionIds = $state<string[]>(untrack(() => data.results?.ownVote?.optionIds ?? []));
	let aucuneConvientApprobation = $state<boolean>(untrack(() => data.results?.ownVote?.aucuneConvient === true));
</script>

<svelte:head>
	<title>{data.choix ? `${data.choix.title} — Laccord` : "Choix à faire — Laccord"}</title>
</svelte:head>

{#if data.forbidden || !data.choix}
	<p class="field-error" role="alert">Ce choix à faire est introuvable ou vous n'y avez pas accès.</p>
{:else}
	{@const choix = data.choix}
	<p class="breadcrumb"><a class="standalone-link" href="/sujets/{choix.sujetId}">&larr; Retour au sujet{data.sujet ? ` « ${data.sujet.title} »` : ""}</a></p>

	<p class="type-line">Choix à faire · {CHOIX_STATUS_LABELS[choix.status] ?? choix.status}</p>
	<h1>{choix.title}</h1>
	{#if choix.detail}<p class="description">{choix.detail}</p>{/if}
	<p class="argument-author">Proposé par <MemberLink list groupId={data.sujet?.groupId ?? ""} userId={choix.authorUserId} label={authorLabel(choix.authorUserId)} members={data.memberNames ?? []} /></p>

	{#if form && "error" in form && form.error}
		<p class="field-error" role="alert">{form.error}</p>
	{/if}

	{#if choix.status === "DISCUSSION"}
		<p class="hint">
			Le vote doit démarrer le {formatDateFr(choix.voteDebutAt)}.
			{#if data.isAuthor || data.isAdminOrModo}
				Vous pouvez le démarrer plus tôt.
			{/if}
		</p>
		{#if data.isAuthor || data.isAdminOrModo}
			<form method="post" action="?/demarrerVote" class="inline-form">
				<button type="submit">Démarrer le vote maintenant</button>
			</form>
		{/if}
	{:else if choix.status === "VOTE"}
		<p class="hint">
			Vote en cours{choix.voteDeadlineAt ? `, jusqu'au ${formatDateFr(choix.voteDeadlineAt)}` : ""}.
			Les résultats restent cachés jusqu'à la clôture ; seule la participation est visible.
		</p>
	{:else}
		<div class="closure-banner" role="status">
			<p>
				<strong>
					{choix.status === "OPTION_RETENUE" ? "Option retenue." : "Non déterminé (égalité)."}
				</strong>
				Ce choix à faire est désormais en lecture seule.
			</p>
		</div>
	{/if}

	<section aria-labelledby="h-options">
		<h2 id="h-options">Options ({data.options?.length ?? 0})</h2>
		{#each data.options ?? [] as option, optionIndex (option.id)}
			{@const optionBalance = data.balance?.[option.id]}
			<div class="option-block">
				<h3>{option.label}</h3>

				{#if choix.status === "DISCUSSION" || choix.status === "VOTE"}
					{#each [{ key: "avantage", label: "Avantages", side: optionBalance?.avantage }, { key: "inconvenient", label: "Inconvénients", side: optionBalance?.inconvenient }] as col}
						<h4 class="column-title">{col.label} ({col.side?.totalCount ?? 0})</h4>
						{#if (col.side?.totalCount ?? 0) === 0}
							<p class="hint">Aucun {col.label.toLowerCase().slice(0, -1)} pour l'instant.</p>
						{:else}
							<ul class="item-list">
								{#each col.side?.shown ?? [] as item (item.id)}
									<li class="item-card">
										<p class="item-text">{item.text}</p>
										<p class="argument-author">— <MemberLink list groupId={data.sujet?.groupId ?? ""} userId={item.authorUserId} label={authorLabel(item.authorUserId)} members={data.memberNames ?? []} /></p>
										{#if choix.status === "DISCUSSION" || choix.status === "VOTE"}
											<form method="post" action="?/reagirItem" class="inline-form">
												<input type="hidden" name="itemId" value={item.id} />
												<input type="hidden" name="type" value="D_ACCORD" />
												<button type="submit" aria-pressed={item.ownReaction === "D_ACCORD"}>
													D'accord ({item.dAccordCount}){item.ownReaction === "D_ACCORD" ? " (votre réaction actuelle)" : ""}
												</button>
											</form>
											<form method="post" action="?/reagirItem" class="inline-form">
												<input type="hidden" name="itemId" value={item.id} />
												<input type="hidden" name="type" value="PAS_D_ACCORD" />
												<button type="submit" class="secondary" aria-pressed={item.ownReaction === "PAS_D_ACCORD"}>
													Pas d'accord ({item.pasDAccordCount}){item.ownReaction === "PAS_D_ACCORD"
														? " (votre réaction actuelle)"
														: ""}
												</button>
											</form>
										{/if}
									</li>
								{/each}
							</ul>
						{/if}
					{/each}

					{#if choix.status === "DISCUSSION"}
						<div class="item-forms">
							<form method="post" action="?/ajouterItem" class="stacked-form">
								<input type="hidden" name="optionId" value={option.id} />
								<input type="hidden" name="type" value="AVANTAGE" />
								<label for="avantage-{option.id}">Ajouter un avantage</label>
								<input id="avantage-{option.id}" name="text" type="text" maxlength="200" required />
								<button type="submit" aria-label="Ajouter un avantage à l'option {optionIndex + 1}">Ajouter</button>
							</form>
							<form method="post" action="?/ajouterItem" class="stacked-form">
								<input type="hidden" name="optionId" value={option.id} />
								<input type="hidden" name="type" value="INCONVENIENT" />
								<label for="inconvenient-{option.id}">Ajouter un inconvénient</label>
								<input id="inconvenient-{option.id}" name="text" type="text" maxlength="200" required />
								<button type="submit" class="secondary" aria-label="Ajouter un inconvénient à l'option {optionIndex + 1}">Ajouter</button>
							</form>
						</div>
					{/if}
				{/if}
			</div>
		{/each}

		{#if choix.status === "DISCUSSION" && (data.options?.length ?? 0) < 4 && (data.isAuthor || data.isAdminOrModo)}
			<form method="post" action="?/ajouterOption" class="stacked-form">
				<label for="new-option-label">Ajouter une option <span class="required-hint">(obligatoire, 4 maximum)</span></label>
				<input id="new-option-label" name="label" type="text" maxlength="100" required />
				<button type="submit">Ajouter cette option</button>
			</form>
		{/if}
	</section>

	{#if choix.status === "DISCUSSION" || choix.status === "VOTE"}
		<section aria-labelledby="h-avis-rapide">
			<h2 id="h-avis-rapide">Pour l'instant, vous penchez pour…</h2>
			<form method="post" action="?/avisRapide" class="action-row">
				{#each data.options ?? [] as option (option.id)}
					<button
						type="submit"
						name="optionId"
						value={option.id}
						aria-pressed={data.avisRapide?.ownOptionId === option.id}
					>
						{option.label}{data.avisRapide?.ownOptionId === option.id ? " (sélectionné)" : ""}
					</button>
				{/each}
				<button type="submit" name="optionId" value="" class="secondary" aria-pressed={data.avisRapide?.ownJeNeSaisPas === true}>
					Je ne sais pas{data.avisRapide?.ownJeNeSaisPas ? " (sélectionné)" : ""}
				</button>
			</form>
			{#if data.avisRapide?.hasGiven && data.avisRapide.breakdown}
				<p class="hint">
					{#each data.options ?? [] as option (option.id)}
						{option.label} : {data.avisRapide.breakdown.perOption[option.id] ?? 0}&nbsp;·&nbsp;
					{/each}
					Je ne sais pas : {data.avisRapide.breakdown.jeNeSaisPas}
				</p>
			{:else}
				<p class="hint">Donnez votre avis pour voir la répartition du groupe.</p>
			{/if}
		</section>
	{/if}

	{#if choix.status === "VOTE"}
		<section aria-labelledby="h-vote">
			<h2 id="h-vote">Votez</h2>
			<p class="hint">
				{data.results?.participantCount ?? 0} personne{(data.results?.participantCount ?? 0) === 1 ? "" : "s"} ont déjà voté.
				Votre vote reste modifiable jusqu'à l'échéance.
			</p>
			<form method="post" action="?/voter" class="stacked-form">
				{#if isSimpleVote}
					<fieldset class="options-fieldset">
						<legend>Votre choix <span class="required-hint">(obligatoire)</span></legend>
						{#each data.options ?? [] as option (option.id)}
							<label class="radio-option">
								<input type="radio" name="simpleChoice" value={option.id} bind:group={simpleChoiceValue} required />
								{option.label}
							</label>
						{/each}
						<label class="radio-option">
							<input type="radio" name="simpleChoice" value="LES_DEUX" bind:group={simpleChoiceValue} />
							Les deux me conviennent
						</label>
						<label class="radio-option">
							<input type="radio" name="simpleChoice" value="AUCUNE" bind:group={simpleChoiceValue} />
							Aucune ne me convient
						</label>
					</fieldset>
				{:else}
					<fieldset class="options-fieldset">
						<legend>Cochez une ou plusieurs options, ou « Aucune ne me convient »</legend>
						{#each data.options ?? [] as option (option.id)}
							<label class="radio-option">
								<input type="checkbox" name="approvedOptions" value={option.id} bind:group={approvedOptionIds} />
								{option.label}
							</label>
						{/each}
						<label class="radio-option">
							<input type="checkbox" name="aucuneConvientApprobation" bind:checked={aucuneConvientApprobation} />
							Aucune ne me convient
						</label>
					</fieldset>
				{/if}
				<button type="submit">Enregistrer mon vote</button>
			</form>
		</section>
	{/if}

	{#if choix.status === "OPTION_RETENUE" || choix.status === "NON_DETERMINE"}
		<section aria-labelledby="h-resultats">
			<h2 id="h-resultats">Résultats</h2>
			<p class="hint">{data.results?.participantCount ?? 0} participant(s) au vote.</p>
			<ul class="item-list">
				{#each data.options ?? [] as option (option.id)}
					<li class="item-card" class:retained={choix.retainedOptionId === option.id}>
						{#if choix.retainedOptionId === option.id}<p class="retained-banner">✓ Option retenue</p>{/if}
						<p class="item-text">{option.label}</p>
						<p class="hint">{data.results?.tally?.perOption[option.id] ?? 0} voix</p>
					</li>
				{/each}
			</ul>
			{#if data.results?.tally}
				<p class="hint">
					{#if "lesDeuxConvient" in data.results.tally}
						Les deux conviennent : {data.results.tally.lesDeuxConvient} ·
					{/if}
					Aucune ne convient : {data.results.tally.aucuneConvient}
				</p>
			{/if}
			{#if choix.status === "NON_DETERMINE"}
				<p class="hint">Égalité entre options : aucune n'a été retenue.</p>
			{/if}
		</section>
	{/if}
{/if}

<style>
	.breadcrumb {
		margin-bottom: 0.5rem;
	}

	.type-line {
		color: var(--color-ink-soft);
		margin: 0;
	}

	.description {
		max-width: 40em;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
		max-width: 36em;
	}

	.closure-banner {
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: 8px;
		padding: 0.8rem 1rem;
		max-width: 36em;
		margin: 1rem 0;
	}

	.hint {
		color: var(--color-ink-soft);
		font-size: 0.9rem;
	}

	.argument-author {
		font-size: 0.85rem;
		color: var(--color-ink-soft);
	}

	section {
		margin-top: 2rem;
		padding-top: 1rem;
		border-top: 1px solid var(--color-border);
	}

	.option-block {
		margin: 1.25rem 0;
		padding: 0.9rem 1rem;
		border: 1px solid var(--color-border);
		border-radius: 10px;
		background: var(--color-surface);
	}

	.column-title {
		font-size: 1rem;
		font-weight: 600;
		color: var(--color-ink);
		line-height: 1.25;
		margin: 0.6rem 0 0.2rem;
	}

	.action-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		margin: 0.75rem 0;
	}

	.inline-form {
		display: inline-block;
		margin: 0.3rem 0.4rem 0.3rem 0;
	}

	.stacked-form {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-width: 32em;
		margin: 0.75rem 0;
	}

	.item-forms {
		display: flex;
		flex-wrap: wrap;
		gap: 1.5rem;
		margin-top: 0.75rem;
	}

	label {
		font-weight: 600;
	}

	.required-hint {
		font-weight: 400;
		color: var(--color-ink-soft);
		font-size: 0.85em;
	}

	input {
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--color-border);
		border-radius: 6px;
		font-size: 0.95rem;
		font-family: inherit;
		background: var(--color-surface);
	}

	button {
		padding: 0.5rem 0.9rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}

	button:hover {
		background: var(--color-accent-dark);
	}

	button.secondary {
		background: var(--color-surface);
		color: var(--color-ink);
		border: 1px solid var(--color-accent);
	}

	button[aria-pressed="true"] {
		outline: 2px solid var(--color-accent-dark);
		outline-offset: 2px;
	}

	.item-list {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0;
		display: flex;
		flex-direction: column;
		gap: 0.6rem;
	}

	.item-card {
		border: 1px solid var(--color-border);
		border-radius: 8px;
		background: var(--color-paper);
		padding: 0.6rem 0.8rem;
	}

	.item-card.retained {
		border-color: var(--color-accent);
		border-width: 2px;
		background: var(--color-surface);
	}

	.retained-banner {
		font-weight: 700;
		color: var(--color-accent-dark);
		margin: 0 0 0.3rem;
	}

	.item-text {
		font-weight: 600;
		margin: 0;
	}

	.options-fieldset {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		border: 1px solid var(--color-border);
		border-radius: 6px;
		padding: 0.6rem 0.75rem;
	}

	.options-fieldset legend {
		font-weight: 600;
		padding: 0 0.3rem;
	}

	.radio-option {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		font-weight: 400;
	}
</style>
