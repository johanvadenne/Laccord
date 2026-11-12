<script lang="ts">
	import MemberLink from "$lib/components/MemberLink.svelte";
	import type { ActionData, PageData } from "./$types";
	import { QUESTION_STATUS_LABELS } from "$lib/sujetLabels";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let memberNameById = $derived(new Map((data.memberNames ?? []).map((m) => [m.userId, m.name])));

	// R-25 : pas d'anonymisation — affiche le vrai nom de l'auteur.
	function authorLabel(authorUserId: string): string {
		if (authorUserId === data.userId) return "Vous";
		const name = memberNameById.get(authorUserId);
		return name ?? "Un membre du groupe";
	}
</script>

<svelte:head>
	<title>{data.question ? `${data.question.title} — Laccord` : "Question — Laccord"}</title>
</svelte:head>

{#if data.forbidden || !data.question}
	<p class="field-error" role="alert">Cette question est introuvable ou vous n'y avez pas accès.</p>
{:else}
	{@const question = data.question}
	<p class="breadcrumb"><a class="standalone-link" href="/sujets/{question.sujetId}">&larr; Retour au sujet{data.sujet ? ` « ${data.sujet.title} »` : ""}</a></p>

	<p class="type-line">Question · {QUESTION_STATUS_LABELS[question.status] ?? question.status}</p>
	<h1>{question.title}</h1>
	{#if question.detail}<p class="description">{question.detail}</p>{/if}
	<p class="argument-author">Posée par <MemberLink list groupId={data.sujet?.groupId ?? ""} userId={question.authorUserId} label={authorLabel(question.authorUserId)} members={data.memberNames ?? []} /></p>

	{#if form && "error" in form && form.error}
		<p class="field-error" role="alert">{form.error}</p>
	{/if}

	{#if question.status !== "OUVERTE"}
		<div class="closure-banner" role="status">
			<p>
				<strong>
					{question.status === "REPONDUE" ? "Répondue." : "Clôturée sans réponse retenue."}
				</strong>
				Cette question est désormais en lecture seule.
			</p>
			{#if question.closureComment}<p>{question.closureComment}</p>{/if}
		</div>
	{:else}
		<form method="post" action="?/interesse" class="inline-form">
			<button type="submit" aria-pressed={question.ownInterest === true}>
				Je me pose aussi la question{question.interestedCount ? ` (${question.interestedCount})` : ""}{question.ownInterest
					? " (déjà signalé)"
					: ""}
			</button>
		</form>
	{/if}

	<h2>Réponses ({data.responses.length})</h2>
	{#if data.responses.length === 0}
		<p class="hint">Aucune réponse pour l'instant.</p>
	{:else}
		<ul class="response-list">
			{#each data.responses as response (response.id)}
				<li class="response-card" class:retained={response.id === question.retainedResponseId}>
					{#if response.id === question.retainedResponseId}
						<p class="retained-banner">✓ Réponse retenue par l'auteur</p>
					{/if}
					<p class="response-text">{response.text}</p>
					<p class="argument-author">— <MemberLink list groupId={data.sujet?.groupId ?? ""} userId={response.authorUserId} label={authorLabel(response.authorUserId)} members={data.memberNames ?? []} /></p>
					<p class="hint">Cette réponse m'aide · {response.supportCount}</p>

					{#if question.status === "OUVERTE"}
						<form method="post" action="?/soutenir" class="inline-form">
							<input type="hidden" name="responseId" value={response.id} />
							<button type="submit" aria-pressed={response.ownSupport}>
								Cette réponse m'aide{response.ownSupport ? " (déjà soutenue par vous)" : ""}
							</button>
						</form>

						{#if data.isAuthor}
							<form method="post" action="?/retenir" class="inline-form">
								<input type="hidden" name="responseId" value={response.id} />
								<button type="submit" class="secondary">Cette réponse me convient</button>
							</form>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if question.status === "OUVERTE"}
		<form method="post" action="?/repondre" class="stacked-form">
			<label for="response-text">Répondre à cette question <span class="required-hint">(obligatoire)</span></label>
			<textarea id="response-text" name="text" rows="3" required></textarea>
			<button type="submit">Envoyer la réponse</button>
		</form>

		{#if data.isAdminOrModo}
			<details class="moderation">
				<summary>Clôturer manuellement (après 7 jours d'inactivité)</summary>
				<form method="post" action="?/cloturer" class="stacked-form">
					<label for="outcome">Issue <span class="required-hint">(obligatoire)</span></label>
					<select id="outcome" name="outcome" required>
						<option value="" selected disabled>Choisir une issue</option>
						<option value="SANS_REPONSE">Sans réponse</option>
						<option value="REPONDUE">Répondue (choisir une réponse ci-dessous)</option>
					</select>
					<span id="retained-response-legend" class="legend">
						Réponse à retenir <span class="optional-hint">(si « Répondue »)</span>
					</span>
					{#if data.responses.length === 0}
						<p class="hint">Aucune réponse n'a encore été apportée à cette question.</p>
					{:else}
						<div class="radio-group" role="group" aria-labelledby="retained-response-legend">
							{#each data.responses as response (response.id)}
								<label class="radio-option">
									<input type="radio" name="retainedResponseId" value={response.id} />
									{response.text} — {authorLabel(response.authorUserId)}
								</label>
							{/each}
						</div>
					{/if}
					<label for="comment">Commentaire <span class="optional-hint">(facultatif)</span></label>
					<textarea id="comment" name="comment" rows="2"></textarea>
					<button type="submit" class="secondary">Clôturer cette question</button>
				</form>
			</details>
		{/if}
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

	.response-list {
		list-style: none;
		padding: 0;
		margin: 0.75rem 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.response-card {
		border: 1px solid var(--color-border);
		border-radius: 10px;
		background: var(--color-surface);
		padding: 0.9rem 1rem;
	}

	.response-card.retained {
		border-color: var(--color-accent);
		border-width: 2px;
	}

	.retained-banner {
		font-weight: 700;
		color: var(--color-accent-dark);
		margin: 0 0 0.3rem;
	}

	.response-text {
		margin: 0 0 0.3rem;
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
