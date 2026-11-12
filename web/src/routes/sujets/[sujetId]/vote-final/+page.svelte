<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { untrack } from "svelte";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import HelpButton from "$lib/components/HelpButton.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { VOTE_FINAL_MOTIF_LABELS } from "$lib/sujetLabels";
	import { participationLine } from "$lib/sujetView";
	import { COMMENT_CAMPS } from "$lib/voteFinalView";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const guard = createSubmitGuard();

	// Valeur sélectionnée liée par `bind:group` (et non trois `checked={...}` recalculés à chaque rendu) : un clic de la personne n'est jamais
	// écrasé par une relecture serveur (régression « modifier un vote échoue en silence »). Initialisée UNE fois, au montage, avec SON choix actuel.
	let voteValeur = $state<"POUR" | "CONTRE" | "ABSTENTION" | "">(untrack(() => (data.results && !data.results.revealed ? (data.results.ownVote ?? "") : "")));
	let commentaire = $state(untrack(() => (form && "commentaire" in form && typeof form.commentaire === "string" ? form.commentaire : "")));

	const error = $derived(form && "error" in form && typeof form.error === "string" ? form.error : null);
	const choiceFault = $derived(error !== null && form !== null && "field" in form && form.field === "valeur");
	const maskFault = $derived(error !== null && form !== null && "context" in form && typeof form.context === "string" && form.context.startsWith("mask-") ? form.context : null);
	const faultField = $derived(error !== null && form !== null && "field" in form && typeof form.field === "string" ? form.field : null);
	const masked = $derived(form !== null && "masked" in form && typeof form.masked === "string");
	const voted = $derived(form !== null && "voted" in form && form.voted === true);
	const upTo = $derived(data.deadline?.upTo ?? "jusqu'à la clôture");

	// Sans choix : le focus va sur le PREMIER choix (le message d'erreur décrit le groupe).
	$effect(() => {
		if (!choiceFault) return;
		const current = form;
		const timer = setTimeout(() => {
			if (current === form) document.querySelector<HTMLInputElement>('input[name="valeur"]')?.focus();
		}, 80);
		return () => clearTimeout(timer);
	});

	const submit: SubmitFunction = () => async ({ update, result }) => {
		// Aucune remise à zéro : la présélection reste sur le choix de la personne ; seul le commentaire est vidé après un succès.
		await update({ reset: false });
		if (result.type === "success") commentaire = "";
	};

	function pct(n: number, total: number): number {
		return total > 0 ? Math.round((n / total) * 100) : 0;
	}

	const CHOICES = [
		{ value: "POUR", label: "Pour", icon: "check" },
		{ value: "CONTRE", label: "Contre", icon: "x" },
		{ value: "ABSTENTION", label: "Abstention", icon: "minus" },
	] as const;
	const CAMP_LABELS = { POUR: "Pour", CONTRE: "Contre", ABSTENTION: "Abstention" } as const;
</script>

<svelte:head>
	<title>{data.sujet ? `Vote final · ${data.sujet.title} · Laccord` : "Vote final · Laccord"}</title>
</svelte:head>

{#if data.forbidden || !data.sujet}
	<h1>Vote final</h1>
	<p class="field-error" role="alert">Ce sujet est introuvable, ou vous n'y avez pas accès.</p>
{:else}
	{@const sujet = data.sujet}
	{@const results = data.results}
	<FormErrorFocus {form} />
	<PageHead backHref="/sujets/{sujet.id}" backLabel="Retour au sujet {sujet.title}" kicker="Vote final" title={sujet.title} ugc />

	{#if !results && data.pending}
		<p class="status" role="status">{data.pending} <a class="standalone-link" href="?nouvel-essai">Réessayer</a></p>
	{:else if !results}
		<p class="status">Le vote n'est pas encore ouvert.</p>
		<p><a class="standalone-link" href="/sujets/{sujet.id}">Retour au sujet</a></p>
	{:else if results.revealed}
		<!-- Verdict annoncé en premier (accessibilité : avant tout détail chiffré). -->
		<section aria-labelledby="h-verdict" class="verdict">
			<h2 id="h-verdict">Résultat : {results.verdict === "VALIDE" ? "Validé" : "Refusé au vote"}</h2>
			<p>{results.motif ? (VOTE_FINAL_MOTIF_LABELS[results.motif] ?? results.motifLabel) : results.motifLabel}</p>
			{#if results.prolonge}<p class="hint">Le vote a été prolongé de 3 jours après une égalité exacte.</p>{/if}
		</section>

		{#if results.tally}
			{@const total = results.tally.pour + results.tally.contre + results.tally.abstention}
			<!-- Chaque barre porte le nombre ET le pourcentage en texte (R-168 : jamais la couleur seule). -->
			<ul class="bars">
				{#each [{ k: "pour", label: "Pour", n: results.tally.pour, icon: "check" }, { k: "contre", label: "Contre", n: results.tally.contre, icon: "x" }, { k: "abstention", label: "Abstention", n: results.tally.abstention, icon: "minus" }] as bar (bar.k)}
					<li>
						<span class="bar-label"><Icon name={bar.icon as "check" | "x" | "minus"} size={18} /> {bar.label} : {bar.n} {bar.n < 2 ? "personne" : "personnes"} ({pct(bar.n, total)} %)</span>
						<span class="bar-track" aria-hidden="true"><span class="bar-fill {bar.k}" style="width: {pct(bar.n, total)}%"></span></span>
					</li>
				{/each}
			</ul>

			<details class="fold">
				<summary>Participation et repère de majorité</summary>
				<p>
					{Math.round((results.participationRatio ?? 0) * 100)} % de participation, seuil de {Math.round((results.quorumRatio ?? 0.2) * 100)} % : {total}
					{total < 2 ? "vote" : "votes"} sur {results.activeMemberCount} {results.activeMemberCount < 2 ? "membre actif" : "membres actifs"}. Parmi les votes Pour et Contre, le camp au-dessus de 50 % l'emporte.
				</p>
			</details>
		{/if}

		<details class="fold">
			<summary>Évolution des avis</summary>
			{#if results.evolutionAvis?.eligible}
				<p>
					Avis initial favorable au Pour : {Math.round((results.evolutionAvis.avantPourRatio ?? 0) * 100)} %. Vote final favorable au Pour : {Math.round((results.evolutionAvis.apresPourRatio ?? 0) * 100)} %
					({results.evolutionAvis.qualifiedCount} personnes).
				</p>
			{:else}
				<p>Il faut au moins 5 personnes ayant donné un avis puis voté pour afficher cette évolution.</p>
			{/if}
		</details>

		<!-- Masquage d'un commentaire : l'erreur est annoncée (role=alert) et reliée au champ du motif ; le succès est confirmé et focalisé. -->
		<StatusMessage tone="error" message={maskFault !== null ? error : null} nonce={form} id="mask-erreur" />
		<StatusMessage tone="success" message={masked ? "Le commentaire est masqué." : null} focusable nonce={form} />

		{#if results.comments}
			{@const all = COMMENT_CAMPS.reduce((sum, camp) => sum + (results.comments?.[camp]?.count ?? 0), 0)}
			<details class="fold" open={maskFault !== null}>
				<summary>Commentaires ({all})</summary>
				<h2 class="sr-only">Commentaires</h2>
				<p class="hint">Les commentaires sont anonymes et dans un ordre mélangé.</p>
				{#each COMMENT_CAMPS as camp (camp)}
					{@const group = results.comments[camp]}
					{#if group}
						<h3>{CAMP_LABELS[camp]} ({group.count})</h3>
						{#if group.comments === null}
							<p class="hint">Moins de 5 votants dans ce groupe : les commentaires ne sont pas affichés.</p>
						{:else if group.comments.length === 0}
							<p class="hint">Aucun commentaire.</p>
						{:else}
							<ul class="comments">
								{#each group.comments as comment, index (index)}
									<li>
										<p class={comment.masked ? "comment masked" : "comment"} data-ugc>{comment.text}</p>
										{#if data.isAdmin && comment.id}
											<details class="mask" open={maskFault === `mask-${comment.id}`}>
												<summary aria-label="Masquer ce commentaire, numéro {index + 1} du camp {CAMP_LABELS[camp]}">Masquer ce commentaire</summary>
												<form method="post" action="?/masquerCommentaire" class="add-form" novalidate use:enhance={(input) => guard.wrap()(input)}>
													<input type="hidden" name="voteId" value={comment.id} />
													<div class="field">
														<label class="lbl" for="motif-{comment.id}">Motif du masquage</label>
														<input
															id="motif-{comment.id}"
															name="motif"
															type="text"
															maxlength="500"
															autocomplete="off"
															aria-invalid={faultField === `motif-${comment.id}` ? "true" : undefined}
														aria-describedby={maskFault === `mask-${comment.id}` ? "mask-erreur" : undefined}
														/>
													</div>
													<button type="submit" class="btn secondary">Confirmer le masquage</button>
												</form>
											</details>
										{/if}
									</li>
								{/each}
							</ul>
						{/if}
					{/if}
				{/each}
			</details>
		{/if}
		<p class="hint">Votre vote est secret : il n'est pas rappelé après la clôture.</p>
	{:else}
		<div class="state">
			<StatusChip label="Vote secret" icon="lock" tone="neutral" />
			{#if data.deadline}<StatusChip label={data.deadline.chip} icon="clock" tone="action" />{/if}
			<HelpButton
				id="aide-vote"
				subject="comment fonctionne ce vote"
				text="Personne ne voit votre vote, pas même l'administrateur. Le résultat n'apparaît qu'à la clôture. Il compte si assez de membres votent. Vous pouvez changer votre vote jusqu'à la clôture."
			/>
		</div>

		<p class="participation">{participationLine(results.participantCount)}</p>
		{#if results.warnLowParticipation}
			<p class="warn" role="status">Moins de 10 membres actifs : le résultat peut manquer de représentativité.</p>
		{/if}

		{#if data.points.length > 0}
			<details class="fold">
				<summary>Ce que le débat a retenu</summary>
				<ul class="points">
					{#each data.points as point, index (index)}<li data-ugc>{point.text}</li>{/each}
				</ul>
				<p><a class="standalone-link" href="/sujets/{sujet.id}/compte-rendu">Lire le compte rendu</a></p>
			</details>
		{/if}

		<StatusMessage tone="success" message={voted ? `Votre vote est enregistré. Vous pouvez le modifier ${upTo}.` : null} focusable nonce={form} />

		{#if data.isActive && sujet.status === "VOTE_FINAL"}
			<form method="post" action="?/voter" class="vote add-form" novalidate use:enhance={(input) => guard.wrap(submit)(input)}>
				<StatusMessage tone="error" message={error} nonce={form} id="vote-erreur" />
				<!-- Fieldset natif (groupe + légende) : le message d'erreur (role=alert) le décrit ; aria-invalid n'est pris en charge ni par le rôle de groupe ni par celui de bouton radio. -->
				<fieldset aria-describedby={choiceFault ? "vote-erreur" : undefined}>
					<legend>Votre choix</legend>
					{#each CHOICES as choice (choice.value)}
						<label class="choice {choice.value.toLowerCase()}">
							<input
								type="radio"
								name="valeur"
								value={choice.value}
								bind:group={voteValeur}
								required
							/>
							<Icon name={choice.icon} size={22} />
							<span>{choice.label}</span>
						</label>
					{/each}
				</fieldset>
				<details class="fold comment" open={commentaire !== ""}>
					<summary>Ajouter un commentaire (facultatif)</summary>
					<div class="field">
						<label class="lbl" for="commentaire">Votre commentaire</label>
						<textarea id="commentaire" name="commentaire" rows="3" maxlength="1000" bind:value={commentaire}></textarea>
					</div>
				</details>
				<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>{results.ownVote ? "Modifier mon vote" : "Voter"}</button>
			</form>
		{:else if !data.isActive}
			<p class="status" role="status">Seul un membre actif du groupe peut voter.</p>
		{:else}
			<p class="status" role="status">Le vote n'est pas ouvert.</p>
			<p><a class="standalone-link" href="/sujets/{sujet.id}">Retour au sujet</a></p>
		{/if}
	{/if}
{/if}

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
		max-width: 40em;
	}

	.status {
		margin: 0 0 var(--space-3);
		color: var(--color-ink-soft);
	}

	.state {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		margin: 0 0 var(--space-2);
	}

	.participation {
		margin: 0 0 var(--space-3);
		font-weight: 600;
	}

	.warn {
		margin: 0 0 var(--space-3);
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--color-warning-border);
		border-radius: var(--radius-button);
		background: var(--color-warning-bg);
		color: var(--color-ink);
	}

	.hint {
		margin: 0 0 var(--space-2);
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.fold {
		margin: 0 0 var(--space-3);
	}

	.fold > summary,
	.mask > summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		cursor: pointer;
		font-weight: 600;
		color: var(--color-accent-dark);
	}

	.points {
		margin: 0 0 var(--space-2);
		padding-left: 1.25rem;
	}

	fieldset {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		padding: 0;
		margin: 0 0 var(--space-2);
		font-weight: 600;
	}

	/* Trois grands choix : 64 px, icône + mot ; le choix actuel se voit par un trait épais, jamais par la couleur seule. */
	.choice {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 64px;
		padding: var(--space-2) var(--space-3);
		border: 2px solid var(--color-muted-border);
		border-radius: var(--radius-button);
		background: var(--color-surface);
		font-weight: 600;
		cursor: pointer;
	}

	.choice:has(input:checked) {
		border: 4px solid var(--color-accent-dark);
		background: var(--color-tint);
		font-weight: 800;
	}

	.choice:has(input:focus-visible) {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}

	.choice input[type="radio"] {
		width: 1.5rem;
		height: 1.5rem;
		margin: 0;
		flex: none;
	}

	.choice.pour :global(svg) {
		color: var(--color-pour);
	}

	.choice.contre :global(svg) {
		color: var(--color-contre);
	}

	.verdict h2 {
		margin: 0 0 var(--space-1);
		font-size: var(--text-title);
	}

	.verdict p {
		margin: 0 0 var(--space-2);
	}

	.bars {
		list-style: none;
		padding: 0;
		margin: var(--space-3) 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		max-width: 36em;
	}

	.bars li {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
	}

	.bar-label {
		display: flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 600;
	}

	.bar-track {
		display: block;
		height: 1rem;
		background: var(--color-border);
		border-radius: 4px;
		overflow: hidden;
	}

	.bar-fill {
		display: block;
		height: 100%;
	}

	.bar-fill.pour {
		background: var(--color-pour);
	}

	.bar-fill.contre {
		background: var(--color-contre);
	}

	.bar-fill.abstention {
		background: var(--color-ink-soft);
	}

	h3 {
		margin: var(--space-3) 0 var(--space-1);
		font-size: var(--text-body);
	}

	.comments {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.comments li {
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-button);
		background: var(--color-surface);
	}

	.comment {
		margin: 0;
		overflow-wrap: break-word;
	}

	.comment.masked {
		color: var(--color-ink-soft);
		font-style: italic;
	}
</style>
