<script lang="ts">
	import { enhance } from "$app/forms";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { successNotice } from "$lib/sujetActions";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { argumentAuthorLabel, memberLabel } from "$lib/sujetView";
	import { plural } from "$lib/textHelpers";
	import { truncateForLinkLabel } from "$lib/text";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const guard = createSubmitGuard();
	const names = $derived(new Map(data.memberNames.map((m) => [m.userId, m.name ?? null] as const)));
	const camp = $derived(data.arg.orientation === "POUR" ? "pour" : "contre");
	const title = $derived(`Une raison ${camp}`);
	const error = $derived(form && "error" in form && typeof form.error === "string" ? form.error : null);
	const context = $derived(form && "context" in form && typeof form.context === "string" ? form.context : "");
	const notice = $derived(successNotice(form));
	const wrap = (input: Parameters<ReturnType<typeof guard.wrap>>[0]) => guard.wrap()(input);
	const label = $derived(truncateForLinkLabel(data.arg.text ?? "", 40));
	const MOTIFS: Array<[string, string]> = [
		["INSULTE", "Propos insultants"],
		["HORS_SUJET", "Hors sujet"],
		["INFO_FAUSSE", "Information fausse"],
		["DONNEES_PERSO", "Données personnelles"],
		["AUTRE", "Autre"],
	];
	const fault = (name: string) => (error && context.startsWith(name) ? "true" : undefined);
</script>

<svelte:head>
	<title>{title} · {data.sujetTitle} · Laccord</title>
</svelte:head>

<FormErrorFocus {form} />
<PageHead backHref="/sujets/{data.sujetId}?onglet=debat" backLabel="Retour au débat" {title} kicker={data.sujetTitle} />

<StatusMessage tone="success" message={notice} focusable nonce={form} />
{#if error && !["reply", "edit", "precise", "report"].some((c) => context.startsWith(c))}
	<StatusMessage tone="error" message={error} focusable nonce={form} />
{/if}

<article class="reason">
	{#if data.arg.isMasked && data.arg.text === null}
		<p class="text muted" role="status">{data.arg.maskedReason}</p>
	{:else}
		<p class="text" data-ugc>{data.arg.text}</p>
		{#if data.arg.detail}<p class="detail" data-ugc>{data.arg.detail}</p>{/if}
	{/if}
	<p class="meta"><span data-ugc>{argumentAuthorLabel(data.arg, names)}</span>{data.arg.linkedFromArgumentId ? " · Précision d'une raison précédente" : ""}</p>
	{#if data.canWrite || data.canReport}
		<form method="post" action="?/reagir" use:enhance={(input) => guard.wrap(undefined, { keepFocus: true })(input)}>
			<input type="hidden" name="argumentId" value={data.arg.id} />
			<input type="hidden" name="type" value="D_ACCORD" />
			<button type="submit" class="agree" aria-pressed={data.arg.ownReaction === "D_ACCORD"} aria-label="D'accord {data.arg.dAccordCount}, avec : {label}">
				<Icon name="check" size={18} /><span>D'accord {data.arg.dAccordCount}</span>
			</button>
		</form>
	{:else}
		<p class="meta">D'accord {data.arg.dAccordCount}</p>
	{/if}
</article>

<section aria-labelledby="h-reponses">
	<h2 id="h-reponses">{data.replies.length === 0 ? "Réponses" : `Réponses (${data.replies.length})`}</h2>
	{#if data.replies.length === 0}
		<p class="muted">Aucune réponse pour l'instant.</p>
	{:else}
		<ul class="replies">
			{#each data.replies as reply (reply.id)}
				<li>
					<p class="reply" data-ugc>{reply.text}</p>
					<p class="meta"><span data-ugc>{memberLabel(reply.authorUserId, data.userId, names)}</span></p>
				</li>
			{/each}
		</ul>
	{/if}

	{#if data.canWrite}
		<form method="post" action="?/repondreArgument" class="add-form" novalidate use:enhance={wrap}>
			<input type="hidden" name="argumentId" value={data.arg.id} />
			<div class="field">
				<label class="lbl" for="reponse">Votre réponse</label>
				<input id="reponse" name="text" type="text" autocomplete="off" enterkeyhint="send" aria-invalid={fault("reply")} aria-describedby={fault("reply") ? "reponse-erreur" : undefined} />
				{#if error && context.startsWith("reply")}<p id="reponse-erreur" class="err" role="alert">{error}</p>{/if}
			</div>
			<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Publier</button>
		</form>
	{/if}
</section>

{#if data.canReport || (data.canWrite && data.arg.isOwnContribution)}
	<section class="more-actions" aria-label="Autres actions sur cette raison">
		{#if data.canReport}
			<details class="more" open={context.startsWith("report")}>
				<summary>Signaler cette raison</summary>
				<form method="post" action="?/signalerArgument" class="add-form" novalidate use:enhance={wrap}>
					<input type="hidden" name="argumentId" value={data.arg.id} />
					<div class="field">
						<label class="lbl" for="motif">Motif du signalement</label>
						<select id="motif" name="motif">
							{#each MOTIFS as [value, text] (value)}<option {value}>{text}</option>{/each}
						</select>
					</div>
					<div class="field">
						<label class="lbl" for="commentaire">Un détail (facultatif)</label>
						<textarea id="commentaire" name="commentaire" rows="3"></textarea>
					</div>
					{#if error && context.startsWith("report")}<p class="err" role="alert">{error}</p>{/if}
					<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Envoyer le signalement</button>
				</form>
			</details>
		{/if}
		{#if data.canWrite && data.arg.isOwnContribution}
			{#if !data.arg.locked}
				<details class="more" open={context.startsWith("edit")}>
					<summary>Modifier ma raison</summary>
					<form method="post" action="?/modifierArgument" class="add-form" novalidate use:enhance={wrap}>
						<input type="hidden" name="argumentId" value={data.arg.id} />
						<div class="field">
							<label class="lbl" for="modif">Votre raison</label>
							<input id="modif" name="text" type="text" autocomplete="off" value={data.arg.text ?? ""} aria-invalid={fault("edit")} aria-describedby={fault("edit") ? "modif-erreur" : undefined} />
							{#if error && context.startsWith("edit")}<p id="modif-erreur" class="err" role="alert">{error}</p>{/if}
						</div>
						<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Enregistrer</button>
					</form>
				</details>
			{:else}
				<details class="more" open={context.startsWith("precise")}>
					<summary>Préciser ma raison</summary>
					<form method="post" action="?/preciserArgument" class="add-form" novalidate use:enhance={wrap}>
						<input type="hidden" name="argumentId" value={data.arg.id} />
						<p class="muted">Cette raison a reçu une réaction ou une réponse : elle ne se modifie plus. Publiez une précision.</p>
						<div class="field">
							<label class="lbl" for="precision">Votre précision</label>
							<input id="precision" name="text" type="text" autocomplete="off" aria-invalid={fault("precise")} aria-describedby={fault("precise") ? "precision-erreur" : undefined} />
							{#if error && context.startsWith("precise")}<p id="precision-erreur" class="err" role="alert">{error}</p>{/if}
						</div>
						<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Publier la précision</button>
					</form>
				</details>
			{/if}
			<details class="more">
				<summary>Retirer ma raison</summary>
				<form method="post" action="?/retirerArgument" class="add-form" use:enhance={wrap}>
					<input type="hidden" name="argumentId" value={data.arg.id} />
					<p class="muted">Votre raison sera retirée du débat. Cette action est définitive.</p>
					<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Confirmer le retrait</button>
				</form>
			</details>
		{/if}
	</section>
{/if}

<style>
	.reason {
		margin: 0 0 var(--space-4);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-border);
		border-left: 6px solid var(--color-pour);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		overflow-wrap: break-word;
	}

	.text {
		margin: 0;
		font-size: var(--text-body);
		font-weight: 600;
	}

	.text.muted,
	.muted {
		color: var(--color-ink-soft);
		font-weight: 400;
	}

	.detail {
		margin: var(--space-2) 0 0;
	}

	.meta {
		margin: var(--space-1) 0 var(--space-2);
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.agree {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 2px solid var(--color-muted-border);
		border-radius: var(--radius-pill);
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.agree[aria-pressed="true"] {
		border: 3px solid var(--color-accent-dark);
		background: var(--color-tint);
		color: var(--color-accent-dark);
		font-weight: 800;
	}

	h2 {
		font-size: var(--text-section);
		margin: 0 0 var(--space-2);
	}

	.replies {
		list-style: none;
		margin: 0 0 var(--space-3);
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
	}

	.reply {
		margin: 0;
		border-left: 3px solid var(--color-border);
		padding-left: var(--space-3);
	}

	.more-actions {
		margin-top: var(--space-4);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.err {
		margin: 0;
		color: var(--color-error);
		font-weight: 600;
	}
</style>
