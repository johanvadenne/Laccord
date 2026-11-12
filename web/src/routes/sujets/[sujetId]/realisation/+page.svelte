<script lang="ts">
	import { enhance } from "$app/forms";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { RESPONSABLE_STATUT_LABELS, TACHE_STATUT_LABELS, TACHE_TYPE_LABELS } from "$lib/sujetLabels";
	import { memberLabel } from "$lib/sujetView";
	import { plural } from "$lib/textHelpers";
	import { successNotice } from "$lib/sujetActions";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const guard = createSubmitGuard();
	const wrap = (input: Parameters<ReturnType<typeof guard.wrap>>[0]) => guard.wrap()(input);
	const names = $derived(new Map((data.memberNames ?? []).map((m) => [m.userId, m.name ?? null] as const)));
	const done = $derived((data.taches ?? []).filter((t) => t.statut === "FAIT").length);
	const error = $derived(form && "error" in form && typeof form.error === "string" ? form.error : null);
	const notice = $derived(successNotice(form));
	const context = $derived(form && "context" in form && typeof form.context === "string" ? form.context : "");
</script>

<svelte:head>
	<title>{data.sujet ? `Réalisation · ${data.sujet.title} · Laccord` : "Réalisation · Laccord"}</title>
</svelte:head>

{#if data.forbidden || !data.sujet}
	<h1>Réalisation</h1>
	<p class="field-error" role="alert">Ce sujet est introuvable, ou vous n'y avez pas accès.</p>
{:else}
	{@const sujet = data.sujet}
	<FormErrorFocus {form} />
	<PageHead backHref="/sujets/{sujet.id}?onglet=taches" backLabel="Retour au sujet {sujet.title}" kicker={sujet.title} title="Réalisation" />
	<StatusMessage tone="success" message={notice} focusable nonce={form} />
	<StatusMessage tone="error" message={error} focusable nonce={form} id="real-erreur" />

	{#if sujet.status !== "VALIDE" && sujet.status !== "REALISATION" && sujet.status !== "TERMINE"}
		<p class="hint">La réalisation commence quand le sujet est validé.</p>
	{:else}
		<section aria-labelledby="h-responsables">
			<h2 id="h-responsables">Responsables ({data.responsables?.length ?? 0})</h2>
			{#if (data.responsables?.length ?? 0) === 0}
				<p class="hint">Aucun responsable pour l'instant.</p>
			{:else}
				<ul class="lines">
					{#each data.responsables ?? [] as r (r.id)}
						<li>
							<p class="text">
								<span data-ugc>{memberLabel(r.userId, data.userId, names)}</span>
								<StatusChip
									label={RESPONSABLE_STATUT_LABELS[r.statut] ?? r.statut}
									icon={r.statut === "ACCEPTE" ? "circle-check" : r.statut === "REFUSE" ? "x" : "clock"}
									tone={r.statut === "ACCEPTE" ? "ok" : r.statut === "REFUSE" ? "neutral" : "warn"}
								/>
							</p>
							{#if r.statut === "PROPOSE" && r.userId === data.userId}
								<div class="actions">
									<form method="post" action="?/repondreResponsable" use:enhance={wrap}>
										<input type="hidden" name="responsableId" value={r.id} />
										<input type="hidden" name="accept" value="true" />
										<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Accepter</button>
									</form>
									<form method="post" action="?/repondreResponsable" use:enhance={wrap}>
										<input type="hidden" name="responsableId" value={r.id} />
										<input type="hidden" name="accept" value="false" />
										<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Refuser</button>
									</form>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}

			{#if data.isAdmin}
				<details class="more" open={context === "responsable"}>
					<summary>Désigner un responsable</summary>
					<form method="post" action="?/designer" class="add-form" novalidate use:enhance={wrap}>
						<div class="field">
							<label class="lbl" for="designer-userId">Membre</label>
							<select id="designer-userId" name="userId">
								<option value="">Choisir un membre</option>
								{#each data.memberNames ?? [] as m (m.userId)}<option value={m.userId}>{m.name ?? m.userId}</option>{/each}
							</select>
						</div>
						<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Désigner</button>
					</form>
				</details>
			{/if}
		</section>

		<section aria-labelledby="h-taches">
			<h2 id="h-taches">Tâches ({data.taches?.length ?? 0}, {plural(done, "faite", "faites")})</h2>
			{#if (data.taches?.length ?? 0) === 0}
				<p class="hint">Aucune tâche pour l'instant.</p>
			{:else}
				<ul class="lines">
					{#each data.taches ?? [] as t (t.id)}
						<li>
							<a class="title" href="/sujets/{sujet.id}/realisation/{t.id}" data-ugc>{t.titre}</a>
							<p class="chips">
								<StatusChip label={TACHE_STATUT_LABELS[t.statut] ?? t.statut} icon={t.statut === "FAIT" ? "circle-check" : t.statut === "EN_COURS" ? "clock" : "minus"} tone={t.statut === "FAIT" ? "ok" : "neutral"} />
								<span class="hint">{TACHE_TYPE_LABELS[t.type] ?? t.type}</span>
								{#if t.chercheDeLAide && t.statut !== "FAIT"}<StatusChip label="Cherche de l'aide" icon="megaphone" tone="action" />{/if}
							</p>
						</li>
					{/each}
				</ul>
			{/if}

			{#if data.isResponsable || data.isAdminOrModo}
				<details class="more" open={context === "tache"}>
					<summary>Ajouter une tâche</summary>
					<form method="post" action="?/creerTache" class="add-form" novalidate use:enhance={wrap}>
						<div class="field">
							<label class="lbl" for="tache-titre">Titre de la tâche</label>
							<input id="tache-titre" name="titre" type="text" autocomplete="off" aria-invalid={context === "tache" && error ? "true" : undefined} aria-describedby={context === "tache" && error ? "real-erreur" : undefined} />
						</div>
						<details class="more">
							<summary>Plus d'options<span class="dflt">{" · Type : simple, sans description"}</span></summary>
							<div class="field">
								<label class="lbl" for="tache-type">Type de tâche</label>
								<select id="tache-type" name="type">
									<option value="SIMPLE">Simple</option>
									<option value="LIEU">Lieu</option>
									<option value="BENEVOLES">Bénévoles</option>
								</select>
							</div>
							<div class="field">
								<label class="lbl" for="tache-description">Description</label>
								<textarea id="tache-description" name="description" rows="3"></textarea>
							</div>
							<label class="check"><input type="checkbox" name="chercheDeLAide" /> <span>Cette tâche cherche de l'aide</span></label>
						</details>
						<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Créer la tâche</button>
					</form>
				</details>
			{/if}
		</section>

		{#if data.isAdmin && sujet.status !== "TERMINE" && (data.taches?.length ?? 0) > 0}
			<section aria-labelledby="h-terminer">
				<h2 id="h-terminer">Clôture</h2>
				{#if done < (data.taches?.length ?? 0)}
					<p class="hint">{plural((data.taches?.length ?? 0) - done, "tâche reste à faire", "tâches restent à faire")}.</p>
				{:else}
					<form method="post" action="?/confirmerTermine" use:enhance={wrap}>
						<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Confirmer la fin du sujet</button>
					</form>
				{/if}
			</section>
		{/if}

		{#if sujet.status === "TERMINE"}
			<p class="state"><StatusChip label="Terminé" icon="circle-check" tone="ok" /></p>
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
		max-width: 36em;
	}

	.hint {
		margin: 0;
		color: var(--color-ink-soft);
	}

	section {
		margin: 0 0 var(--space-4);
		max-width: 40rem;
	}

	h2 {
		margin: 0 0 var(--space-2);
		font-size: var(--text-section);
	}

	.lines {
		list-style: none;
		margin: 0 0 var(--space-3);
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	.lines li {
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-button);
		background: var(--color-surface);
	}

	.text,
	.chips {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		margin: 0;
	}

	.title {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}

	.actions form,
	section form {
		margin: 0;
	}

	.dflt {
		font-weight: 400;
		color: var(--color-ink-soft);
	}

	.check {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 44px;
		font-weight: 600;
	}

	.state {
		margin: 0;
	}
</style>
