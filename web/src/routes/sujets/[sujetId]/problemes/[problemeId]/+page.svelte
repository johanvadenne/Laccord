<script lang="ts">
	import MemberLink from "$lib/components/MemberLink.svelte";
	import type { ActionData, PageData } from "./$types";
	import { PROBLEME_STATUS_LABELS } from "$lib/sujetLabels";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let memberNameById = $derived(new Map((data.memberNames ?? []).map((m) => [m.userId, m.name])));
	let solutionTitleById = $derived(new Map((data.solutions ?? []).map((s) => [s.id, s.title])));

	// R-25 : pas d'anonymisation — affiche le vrai nom de l'auteur.
	function authorLabel(authorUserId: string): string {
		if (authorUserId === data.userId) return "Vous";
		const name = memberNameById.get(authorUserId);
		return name ?? "Un membre du groupe";
	}
</script>

<svelte:head>
	<title>{data.probleme ? `${data.probleme.title} — Laccord` : "Problème — Laccord"}</title>
</svelte:head>

{#if data.forbidden || !data.probleme}
	<p class="field-error" role="alert">Ce problème est introuvable ou vous n'y avez pas accès.</p>
{:else}
	{@const probleme = data.probleme}
	<p class="breadcrumb"><a class="standalone-link" href="/sujets/{probleme.sujetId}">&larr; Retour au sujet{data.sujet ? ` « ${data.sujet.title} »` : ""}</a></p>

	<p class="type-line">Problème à résoudre · {PROBLEME_STATUS_LABELS[probleme.status] ?? probleme.status}</p>
	<h1>{probleme.title}</h1>
	{#if probleme.detail}<p class="description">{probleme.detail}</p>{/if}
	<p class="argument-author">Signalé par <MemberLink list groupId={data.sujet?.groupId ?? ""} userId={probleme.authorUserId} label={authorLabel(probleme.authorUserId)} members={data.memberNames ?? []} /></p>

	{#if form && "error" in form && form.error}
		<p class="field-error" role="alert">{form.error}</p>
	{/if}

	{#if probleme.status !== "OUVERT"}
		<div class="closure-banner" role="status">
			<p>
				<strong>{probleme.status === "RESOLU" ? "Résolu." : "Non résolu."}</strong>
				Ce problème est désormais en lecture seule.
			</p>
			{#if probleme.closureComment}<p>{probleme.closureComment}</p>{/if}
		</div>
	{:else}
		<section aria-labelledby="h-avis-probleme">
			<h2 id="h-avis-probleme">Est-ce un vrai problème selon vous ?</h2>
			<form method="post" action="?/avis" class="action-row">
				<button type="submit" name="valeur" value="OUI" aria-pressed={data.avisSummary?.ownValeur === "OUI"}>
					Oui{data.avisSummary?.ownValeur === "OUI" ? " (sélectionné)" : ""}
				</button>
				<button
					type="submit"
					name="valeur"
					value="NON"
					class="secondary"
					aria-pressed={data.avisSummary?.ownValeur === "NON"}
				>
					Non{data.avisSummary?.ownValeur === "NON" ? " (sélectionné)" : ""}
				</button>
				<button
					type="submit"
					name="valeur"
					value="JE_NE_SAIS_PAS"
					class="secondary"
					aria-pressed={data.avisSummary?.ownValeur === "JE_NE_SAIS_PAS"}
				>
					Je ne sais pas{data.avisSummary?.ownValeur === "JE_NE_SAIS_PAS" ? " (sélectionné)" : ""}
				</button>
			</form>
			{#if data.avisSummary?.hasGiven && data.avisSummary.breakdown}
				<p class="hint">
					Répartition : {data.avisSummary.breakdown.oui} Oui · {data.avisSummary.breakdown.non} Non ·
					{data.avisSummary.breakdown.jeNeSaisPas} Je ne sais pas.
				</p>
			{:else}
				<p class="hint">Donnez votre avis pour voir la répartition des avis du groupe.</p>
			{/if}
		</section>
	{/if}

	<section aria-labelledby="h-solutions">
		<h2 id="h-solutions">Solutions ({data.solutions.length})</h2>
		{#if data.solutions.length === 0}
			<p class="hint">Aucune solution proposée pour l'instant.</p>
		{:else}
			<ul class="solution-list">
				{#each data.solutions as solution (solution.id)}
					<li
						class="solution-card"
						class:retained={solution.id === probleme.retainedSolutionId}
						id="solution-{solution.id}"
						tabindex="-1"
					>
						{#if solution.id === probleme.retainedSolutionId}
							<p class="retained-banner">✓ Solution retenue</p>
						{/if}
						<p class="solution-title">{solution.title}</p>
						{#if solution.detail}<p class="description">{solution.detail}</p>{/if}
						<p class="argument-author">— <MemberLink list groupId={data.sujet?.groupId ?? ""} userId={solution.authorUserId} label={authorLabel(solution.authorUserId)} members={data.memberNames ?? []} /></p>

						{#if probleme.status === "OUVERT"}
							<form method="post" action="?/soutenir" class="inline-form">
								<input type="hidden" name="solutionId" value={solution.id} />
								<button type="submit" aria-pressed={solution.ownSupport}>
									Me convient ({solution.supportCount}){solution.ownSupport ? " (déjà soutenue par vous)" : ""}
								</button>
							</form>
							{#if solution.remainingForRetention > 0}
								<p class="hint">Encore {solution.remainingForRetention} soutien{solution.remainingForRetention === 1 ? "" : "s"} pour la retenir.</p>
							{/if}
						{/if}

						{#if solution.improvedByIds.length > 0}
							<p class="hint">
								💡 Amélioration{solution.improvedByIds.length === 1 ? "" : "s"} proposée{solution.improvedByIds.length === 1 ? "" : "s"} :
								{#each solution.improvedByIds as improvedId, i (improvedId)}
									{i > 0 ? ", " : ""}<a href="#solution-{improvedId}">{solutionTitleById.get(improvedId) ?? "Voir l'amélioration"}</a>
								{/each}
							</p>
						{/if}
						{#if solution.parentSolutionId}
							<p class="hint">Amélioration d'une solution précédente.</p>
						{/if}

						<details>
							<summary>Voir le détail ({solution.replyCount} réponse{solution.replyCount === 1 ? "" : "s"})</summary>

							{#if (data.solutionReplies?.[solution.id]?.length ?? 0) > 0}
								<ul class="reply-list">
									{#each data.solutionReplies?.[solution.id] ?? [] as reply (reply.id)}
										<li class="reply-item">
											<p class="reply-text">{reply.text}</p>
											<p class="argument-author">— <MemberLink list groupId={data.sujet?.groupId ?? ""} userId={reply.authorUserId} label={authorLabel(reply.authorUserId)} members={data.memberNames ?? []} /></p>
										</li>
									{/each}
								</ul>
							{/if}

							{#if probleme.status === "OUVERT"}
								<form method="post" action="?/repondreSolution" class="stacked-form">
									<input type="hidden" name="solutionId" value={solution.id} />
									<label for="reply-{solution.id}">Répondre <span class="required-hint">(obligatoire)</span></label>
									<textarea id="reply-{solution.id}" name="text" rows="2" required></textarea>
									<button type="submit">Envoyer la réponse</button>
								</form>

								<form method="post" action="?/ameliorer" class="stacked-form">
									<input type="hidden" name="solutionId" value={solution.id} />
									<label for="improve-title-{solution.id}">Proposer une amélioration <span class="required-hint">(obligatoire)</span></label>
									<input id="improve-title-{solution.id}" name="title" type="text" maxlength="200" required />
									<label for="improve-detail-{solution.id}">Détail <span class="optional-hint">(facultatif)</span></label>
									<textarea id="improve-detail-{solution.id}" name="detail" rows="2"></textarea>
									<button type="submit">Publier l'amélioration</button>
								</form>
							{/if}
						</details>
					</li>
				{/each}
			</ul>
		{/if}

		{#if probleme.status === "OUVERT"}
			<form method="post" action="?/proposerSolution" class="stacked-form">
				<label for="solution-title">Proposer une solution <span class="required-hint">(obligatoire)</span></label>
				<input id="solution-title" name="title" type="text" maxlength="200" placeholder="Par exemple : Installer un grillage" required />
				<label for="solution-detail">Détail <span class="optional-hint">(facultatif)</span></label>
				<textarea id="solution-detail" name="detail" rows="2"></textarea>
				<button type="submit">Proposer cette solution</button>
			</form>
		{/if}
	</section>

	{#if probleme.status === "OUVERT" && data.isAdminOrModo}
		<details class="moderation">
			<summary>Clôturer manuellement (après 7 jours d'inactivité)</summary>
			<form method="post" action="?/cloturer" class="stacked-form">
				<label for="outcome">Issue <span class="required-hint">(obligatoire)</span></label>
				<select id="outcome" name="outcome" required>
					<option value="" selected disabled>Choisir une issue</option>
					<option value="NON_RESOLU">Non résolu</option>
					<option value="RESOLU">Résolu (choisir une solution ci-dessous)</option>
				</select>
				<span id="retained-solution-legend" class="legend">
					Solution à retenir <span class="optional-hint">(si « Résolu »)</span>
				</span>
				{#if data.solutions.length === 0}
					<p class="hint">Aucune solution n'a encore été proposée pour ce problème.</p>
				{:else}
					<div class="radio-group" role="group" aria-labelledby="retained-solution-legend">
						{#each data.solutions as solution (solution.id)}
							<label class="radio-option">
								<input type="radio" name="retainedSolutionId" value={solution.id} />
								{solution.title} — {authorLabel(solution.authorUserId)}
							</label>
						{/each}
					</div>
				{/if}
				<label for="comment">Commentaire <span class="optional-hint">(facultatif)</span></label>
				<textarea id="comment" name="comment" rows="2"></textarea>
				<button type="submit" class="secondary">Clôturer ce problème</button>
			</form>
		</details>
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
		margin: 1rem 0;
	}

	label {
		font-weight: 600;
	}

	.required-hint,
	.optional-hint {
		font-weight: 400;
		color: var(--color-ink-soft);
		font-size: 0.85em;
	}

	input,
	textarea,
	select {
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

	.solution-list {
		list-style: none;
		padding: 0;
		margin: 0.75rem 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.solution-card {
		border: 1px solid var(--color-border);
		border-radius: 10px;
		background: var(--color-surface);
		padding: 0.9rem 1rem;
	}

	.solution-card.retained {
		border-color: var(--color-accent);
		border-width: 2px;
	}

	.retained-banner {
		font-weight: 700;
		color: var(--color-accent-dark);
		margin: 0 0 0.3rem;
	}

	.solution-title {
		font-weight: 600;
		margin: 0;
	}

	details {
		margin-top: 0.5rem;
	}

	summary {
		cursor: pointer;
		font-size: 0.9rem;
	}

	.reply-list {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.reply-item {
		border-left: 3px solid var(--color-border);
		padding: 0.3rem 0 0.3rem 0.7rem;
	}

	.reply-text {
		margin: 0;
	}

	.moderation {
		margin-top: 1.5rem;
		border-top: 1px dashed var(--color-border);
		padding-top: 1rem;
	}

	.legend {
		font-weight: 600;
	}

	.radio-group {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		margin: 0.2rem 0 0.4rem;
	}

	.radio-option {
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		font-weight: 400;
	}
</style>
