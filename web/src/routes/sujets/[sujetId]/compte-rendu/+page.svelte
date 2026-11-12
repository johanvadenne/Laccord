<script lang="ts">
	import { afterNavigate } from "$app/navigation";
	import { enhance } from "$app/forms";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import HelpButton from "$lib/components/HelpButton.svelte";
	import Icon from "$lib/components/Icon.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { focusNoticeAfterNavigation } from "$lib/dialogFocus";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { COMPTE_RENDU_NOTE_TYPE_LABELS, COMPTE_RENDU_PROTECTED_SECTIONS, COMPTE_RENDU_SECTION_ORDER, COMPTE_RENDU_SIGNALEMENT_MOTIF_LABELS } from "$lib/sujetLabels";
	import { compteRenduLine, compteRenduSectionTitle, memberLabel } from "$lib/sujetView";
	import type { ActionData, PageData } from "./$types";

	type SectionKey = (typeof COMPTE_RENDU_SECTION_ORDER)[number];

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const guard = createSubmitGuard();
	const names = $derived(new Map((data.memberNames ?? []).map((m) => [m.userId, m.name ?? null] as const)));
	const wrap = (input: Parameters<ReturnType<typeof guard.wrap>>[0]) => guard.wrap()(input);
	const error = $derived(form && "error" in form && typeof form.error === "string" ? form.error : null);
	const notice = $derived(
		form && "approved" in form
			? "Le compte rendu est approuvé et publié. Le vote final est ouvert."
			: form && "noteAdded" in form
				? "La note est ajoutée."
				: form && "ligneRetiree" in form
					? "La ligne est retirée."
					: form && "signalementCreated" in form
						? "Votre signalement est envoyé."
						: form && "signalementAnswered" in form
							? "Votre réponse est enregistrée."
							: (data.publishedMessage ?? null),
	);
	const context = $derived(form && "context" in form && typeof form.context === "string" ? form.context : null);

	/** Arrivée après la clôture du débat : le focus va sur la confirmation une fois la navigation terminée (jamais sur <body>). */
	afterNavigate(() => {
		if (data.publishedMessage) void focusNoticeAfterNavigation("cr-notice");
	});

	/** En relecture, les sections verrouillées (résultats déjà établis) sont repliées en un seul bloc ; le reste se relit et se corrige. */
	const lockedKeys = COMPTE_RENDU_SECTION_ORDER.filter((k) => COMPTE_RENDU_PROTECTED_SECTIONS.includes(k));
	const openKeys = COMPTE_RENDU_SECTION_ORDER.filter((k) => !COMPTE_RENDU_PROTECTED_SECTIONS.includes(k));
</script>

<svelte:head>
	<title>{data.sujet ? `Compte rendu · ${data.sujet.title} · Laccord` : "Compte rendu · Laccord"}</title>
</svelte:head>

{#snippet lines(view: NonNullable<PageData["view"]>, sectionKey: SectionKey, locked: boolean, level: 2 | 3)}
	{@const cr = view.compteRendu}
	{@const section = cr.contenuActuel.sections[sectionKey]}
	{@const editable = cr.statut === "EN_RELECTURE"}
	{#if section && (section.lignes.length > 0 || (data.isActive && editable && !locked))}
		<section aria-labelledby="h-section-{sectionKey}" class="block">
			<div class="sec-head">
				<svelte:element this={level === 2 ? "h2" : "h3"} id="h-section-{sectionKey}" class="sec-title">{compteRenduSectionTitle(sectionKey, section.titre)}</svelte:element>
				{#if data.isActive && editable}
					<!-- Le signalement vise la SECTION (l'action ne porte que `sectionCle`) : un seul bouton par section, sur la ligne du titre. -->
					<details class="signal" open={context === `signal-${sectionKey}`}>
						<summary aria-label="Signaler un problème dans la section {section.titre}">Signaler</summary>
						<form method="post" action="?/signaler" class="add-form" novalidate use:enhance={wrap}>
							<input type="hidden" name="compteRenduId" value={cr.id} />
							<input type="hidden" name="sectionCle" value={sectionKey} />
							<div class="field">
								<label class="lbl" for="motif-{sectionKey}">Motif</label>
								<select id="motif-{sectionKey}" name="motif">
									{#each Object.entries(COMPTE_RENDU_SIGNALEMENT_MOTIF_LABELS) as [value, label] (value)}<option {value}>{label}</option>{/each}
								</select>
							</div>
							<div class="field">
								<label class="lbl" for="commentaire-{sectionKey}">Votre commentaire</label>
								<textarea id="commentaire-{sectionKey}" name="commentaire" rows="3" required></textarea>
							</div>
							<button type="submit" class="btn secondary">Envoyer le signalement</button>
						</form>
					</details>
				{/if}
			</div>
			{#if section.lignes.length > 0}
				<ul class="lines">
					{#each section.lignes as ligne, index (ligne.cle)}
						{@const removed = ligne.texte.startsWith("[Retiré]")}
						<li>
							<p class={removed ? "text removed" : "text"} data-ugc>{compteRenduLine(ligne.texte)}</p>
							{#if data.isAdmin && editable && !locked && !removed}
								<form method="post" action="?/retirerLigne" use:enhance={wrap}>
									<input type="hidden" name="compteRenduId" value={cr.id} />
									<input type="hidden" name="sectionCle" value={sectionKey} />
									<input type="hidden" name="ligneCle" value={ligne.cle} />
									<button type="submit" class="small-btn" aria-label="Retirer la ligne {index + 1} de la section {section.titre}">Retirer</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	{/if}
{/snippet}

{#if data.forbidden || !data.sujet}
	<h1>Compte rendu du débat</h1>
	<p class="field-error" role="alert">Ce sujet est introuvable, ou vous n'y avez pas accès.</p>
{:else}
	{@const sujet = data.sujet}
	<FormErrorFocus {form} />
	<PageHead backHref="/sujets/{sujet.id}" backLabel="Retour au sujet {sujet.title}" kicker={sujet.title} title="Compte rendu du débat" />
	<StatusMessage tone="success" message={notice} focusable nonce={form} id="cr-notice" />
	<StatusMessage tone="error" message={error} focusable nonce={form} />

	{#if data.noCompteRendu || !data.view}
		<p class="hint">Le compte rendu n'est pas encore prêt.</p>
	{:else}
		{@const view = data.view}
		{@const cr = view.compteRendu}
		{@const editable = cr.statut === "EN_RELECTURE"}

		<div class="state">
			<StatusChip
				label={cr.statut === "APPROUVE" ? "Approuvé et publié" : cr.statut === "EN_RELECTURE" ? "En relecture" : "Brouillon"}
				icon={cr.statut === "APPROUVE" ? "circle-check" : "clock"}
				tone={cr.statut === "APPROUVE" ? "ok" : "warn"}
			/>
			{#if cr.statut === "EN_RELECTURE" && cr.relectureDeadline}<span class="hint">Jusqu'au {new Date(cr.relectureDeadline).toLocaleDateString("fr-FR")}</span>{/if}
			<HelpButton id="aide-cr" subject="sections verrouillées" text="Les résultats déjà établis sont verrouillés : ils ne se modifient pas. Les autres lignes peuvent être signalées par les membres, ou retirées par l'administrateur." />
		</div>

		{#if data.isAdmin && editable}
			<section class="approve" aria-label="Publication du compte rendu">
				<form method="post" action="?/approuver" use:enhance={wrap}>
					<input type="hidden" name="compteRenduId" value={cr.id} />
					<button type="submit" class="btn" aria-describedby="approve-hint" aria-disabled={guard.pending ? "true" : undefined}>Approuver le compte rendu</button>
				</form>
				<p id="approve-hint" class="hint">Approuver ouvre le vote final.</p>
				<details class="more" open={context === "note"}>
					<summary>Ajouter une note</summary>
					<form method="post" action="?/ajouterNote" class="add-form" novalidate use:enhance={wrap}>
						<input type="hidden" name="compteRenduId" value={cr.id} />
						<div class="field">
							<label class="lbl" for="note-type">Type de note</label>
							<select id="note-type" name="type">
								{#each Object.entries(COMPTE_RENDU_NOTE_TYPE_LABELS) as [value, label] (value)}<option {value}>{label}</option>{/each}
							</select>
						</div>
						<div class="field">
							<label class="lbl" for="note-text">Votre note</label>
							<textarea id="note-text" name="text" rows="3"></textarea>
						</div>
						<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Ajouter la note</button>
					</form>
				</details>
			</section>
		{/if}

		{#each view.notes.filter((n) => n.type === "INTRODUCTION") as note (note.id)}
			<section aria-labelledby="h-intro-{note.id}" class="block">
				<h2 id="h-intro-{note.id}" class="sec-title">Introduction</h2>
				<p data-ugc>{note.text}</p>
				<p class="hint">Note de <span data-ugc>{memberLabel(note.authorUserId, data.userId, names)}</span></p>
			</section>
		{/each}

		{#if editable}
			{#each openKeys as sectionKey (sectionKey)}
				{@render lines(view, sectionKey, false, 2)}
			{/each}
			<details class="locked">
				<summary><Icon name="lock" size={18} /> Résultats établis</summary>
				{#each lockedKeys as sectionKey (sectionKey)}
					{@render lines(view, sectionKey, true, 3)}
				{/each}
			</details>
		{:else}
			{#each COMPTE_RENDU_SECTION_ORDER as sectionKey (sectionKey)}
				{@render lines(view, sectionKey, COMPTE_RENDU_PROTECTED_SECTIONS.includes(sectionKey), 2)}
			{/each}
		{/if}

		{#each view.notes.filter((n) => n.type === "NOTE" || n.type === "CONCLUSION") as note (note.id)}
			<section aria-labelledby="h-note-{note.id}" class="block">
				<h2 id="h-note-{note.id}" class="sec-title">{note.type === "CONCLUSION" ? "Conclusion" : "Note"}</h2>
				<p data-ugc>{note.text}</p>
				<p class="hint">Note de <span data-ugc>{memberLabel(note.authorUserId, data.userId, names)}</span></p>
			</section>
		{/each}

		{#if view.signalements.length > 0}
			<section aria-labelledby="h-signalements" class="block">
				<h2 id="h-signalements" class="sec-title">Signalements ({view.signalements.length})</h2>
				<ul class="lines">
					{#each view.signalements as s, index (s.id)}
						<li class="stack">
							<p class="text"><strong>{COMPTE_RENDU_SIGNALEMENT_MOTIF_LABELS[s.motif] ?? s.motif}</strong> · <span data-ugc>{s.commentaire}</span></p>
							<p class="hint">Signalé par <span data-ugc>{memberLabel(s.authorUserId, data.userId, names)}</span></p>
							{#if s.reponseStatut === "EN_ATTENTE"}
								{#if data.isAdmin}
									<details class="signal" open={context === `reponse-${s.id}`}>
										<summary aria-label="Répondre au signalement {index + 1}">Répondre</summary>
										<form method="post" action="?/repondreSignalement" class="add-form" novalidate use:enhance={wrap}>
											<input type="hidden" name="signalementId" value={s.id} />
											<div class="field">
												<label class="lbl" for="reponse-{s.id}">Votre réponse</label>
												<textarea id="reponse-{s.id}" name="reponseAdmin" rows="3"></textarea>
											</div>
											<div class="actions">
												<button type="submit" name="reponseStatut" value="CORRIGE" class="btn" aria-label="Marquer le signalement {index + 1} corrigé">Marquer corrigé</button>
												<button type="submit" name="reponseStatut" value="NON_CORRIGE" class="btn secondary" aria-label="Marquer le signalement {index + 1} non corrigé">Marquer non corrigé</button>
											</div>
										</form>
									</details>
								{:else}
									<p class="hint">En attente de réponse.</p>
								{/if}
							{:else}
								<p><StatusChip label={s.reponseStatut === "CORRIGE" ? "Corrigé" : "Non corrigé"} icon={s.reponseStatut === "CORRIGE" ? "circle-check" : "minus"} tone={s.reponseStatut === "CORRIGE" ? "ok" : "neutral"} /> <span data-ugc>{s.reponseAdmin}</span></p>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
	{/if}
{/if}

<style>
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
		max-width: 40em;
	}

	.state {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		margin: 0 0 var(--space-2);
	}

	.hint {
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	section {
		margin: 0 0 var(--space-3);
		max-width: 44rem;
	}

	h2,
	.sec-title {
		margin: 0 0 var(--space-1);
		font-size: var(--text-section);
	}

	h3.sec-title {
		font-size: 1rem;
	}

	.approve {
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-accent);
		border-radius: var(--radius-card);
		background: var(--color-tint);
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.approve p,
	.approve form {
		margin: 0;
	}

	.sec-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0 var(--space-2);
	}

	.sec-head .signal[open] {
		flex: 1 1 100%;
	}

	.locked {
		margin: 0 0 var(--space-3);
		max-width: 44rem;
	}

	.locked > summary {
		display: flex;
		align-items: center;
		gap: var(--space-1);
		min-height: 44px;
		font-weight: 600;
		color: var(--color-accent-dark);
		cursor: pointer;
	}

	.locked[open] > summary {
		margin-bottom: var(--space-2);
	}

	.lines {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.lines li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0 var(--space-2);
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-button);
		background: var(--color-surface);
		overflow-wrap: break-word;
	}

	.lines li.stack {
		display: block;
		padding: var(--space-2) var(--space-3);
	}

	.lines li form {
		margin: 0;
	}

	.text {
		margin: 0;
		flex: 1 1 14rem;
		min-width: 0;
	}

	.text.removed {
		color: var(--color-ink-soft);
		font-style: italic;
	}

	.small-btn,
	.signal > summary {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0 var(--space-2);
		border: 0;
		background: transparent;
		color: var(--color-accent-dark);
		font: inherit;
		font-weight: 600;
		text-decoration: underline;
		cursor: pointer;
		list-style: none;
	}

	.signal > summary::-webkit-details-marker {
		display: none;
	}
</style>
