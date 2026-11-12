<script lang="ts">
	import DiscoveryTip from "$lib/components/DiscoveryTip.svelte";
	import type { ActionData, PageData } from "./$types";
	import { TACHE_LIEU_NIVEAU_LABELS, TACHE_STATUT_LABELS, TACHE_TYPE_LABELS } from "$lib/sujetLabels";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let memberNameById = $derived(new Map((data.memberNames ?? []).map((m) => [m.userId, m.name])));
	function memberLabel(userId: string): string {
		if (userId === data.userId) return "Vous";
		return memberNameById.get(userId) ?? "Un membre du groupe";
	}

	let hasProposedAide = $derived((data.detail?.aides ?? []).some((a) => a.userId === data.userId));
</script>

<svelte:head>
	<title>{data.detail?.tache.titre ? `${data.detail.tache.titre} — Laccord` : "Tâche — Laccord"}</title>
</svelte:head>

{#if data.forbidden || !data.sujet || !data.detail}
	<p class="field-error" role="alert">Cette tâche est introuvable, ou vous n'y avez pas accès.</p>
{:else}
	{@const sujet = data.sujet}
	{@const detail = data.detail}
	{@const tache = detail.tache}
	<p class="breadcrumb"><a class="standalone-link" href="/sujets/{sujet.id}?onglet=taches">&larr; Retour aux tâches</a></p>
	<h1>{tache.titre}</h1>
	<DiscoveryTip kind="TACHE" />
	<p class="status-line">
		Type : <strong>{TACHE_TYPE_LABELS[tache.type] ?? tache.type}</strong> · Statut : <strong>{TACHE_STATUT_LABELS[tache.statut] ?? tache.statut}</strong>
	</p>
	{#if tache.description}<p>{tache.description}</p>{/if}

	{#if form && "error" in form && form.error}
		<p class="field-error" role="alert">{form.error}</p>
	{/if}

	<section aria-labelledby="h-responsables">
		<h2 id="h-responsables">{detail.responsables.length > 1 ? "Responsables" : "Responsable"}</h2>
		{#if detail.responsables.length === 0}
			<p class="hint">Aucun responsable.</p>
		{:else}
			<ul class="plain-list">
				{#each detail.responsables as r (r.userId)}
					<li>{memberLabel(r.userId)}{r.estCoResponsable ? " (co-responsable)" : ""}</li>
				{/each}
			</ul>
		{/if}
	</section>

	{#if data.canManage}
		<section aria-labelledby="h-statut">
			<h2 id="h-statut">Changer le statut</h2>
			<form method="post" action="?/changerStatut" class="action-row">
				<button type="submit" name="statut" value="A_FAIRE" aria-pressed={tache.statut === "A_FAIRE"}>À faire</button>
				<button type="submit" name="statut" value="EN_COURS" class="secondary" aria-pressed={tache.statut === "EN_COURS"}>En cours</button>
				<button type="submit" name="statut" value="FAIT" class="secondary" aria-pressed={tache.statut === "FAIT"}>Fait</button>
			</form>
		</section>
	{/if}

	{#if tache.type === "LIEU"}
		<section aria-labelledby="h-lieu">
			<h2 id="h-lieu">Lieu</h2>
			{#if detail.lieu}
				<p>
					{TACHE_LIEU_NIVEAU_LABELS[detail.lieu.niveau] ?? detail.lieu.niveau} — {detail.lieu.lieuTexte}
					{#if detail.lieu.nomLieu}({detail.lieu.nomLieu}){/if}
				</p>
				{#if detail.lieu.precisions}<p class="hint">{detail.lieu.precisions}</p>{/if}
			{:else if data.canManage}
				<form method="post" action="?/proposerLieu" class="stacked-form">
					<label for="niveau">Niveau <span class="required-hint">(obligatoire)</span></label>
					<select id="niveau" name="niveau">
						{#each Object.entries(TACHE_LIEU_NIVEAU_LABELS) as [value, label] (value)}
							<option {value}>{label}</option>
						{/each}
					</select>
					<label for="lieuTexte">Lieu <span class="required-hint">(obligatoire)</span></label>
					<input id="lieuTexte" name="lieuTexte" type="text" maxlength="300" required />
					<label for="nomLieu">Nom du lieu <span class="optional-hint">(facultatif)</span></label>
					<input id="nomLieu" name="nomLieu" type="text" maxlength="200" />
					<label for="precisions">Précisions <span class="optional-hint">(facultatif)</span></label>
					<textarea id="precisions" name="precisions" rows="2"></textarea>
					<button type="submit">Proposer ce lieu</button>
				</form>
			{:else}
				<p class="hint">Aucun lieu proposé pour l'instant.</p>
			{/if}
		</section>
	{/if}

	{#if tache.type === "BENEVOLES"}
		<section aria-labelledby="h-creneaux">
			<h2 id="h-creneaux">Créneaux</h2>
			{#if (data.creneaux?.length ?? 0) === 0}
				<p class="hint">Aucun créneau pour l'instant.</p>
			{:else}
				<ul class="ligne-list">
					{#each data.creneaux ?? [] as c (c.id)}
						<li class="ligne-item">
							<p class="ligne-texte">
								{new Date(c.debut).toLocaleString("fr-FR")} — {new Date(c.fin).toLocaleString("fr-FR")}
								· {c.placesRestantes} place{c.placesRestantes === 1 ? "" : "s"} restante{c.placesRestantes === 1 ? "" : "s"} sur {c.placesDisponibles}
							</p>
							{#if c.complet}
								<p class="status-badge">Complet</p>
							{:else if data.isActive}
								<form method="post" action="?/inscrireCreneau" class="inline-form">
									<input type="hidden" name="creneauId" value={c.id} />
									<label for="quantite-{c.id}">Nombre de personnes</label>
									<input id="quantite-{c.id}" name="quantite" type="number" min="1" max="50" value="1" />
									<button
										type="submit"
										aria-label="S'inscrire au créneau du {new Date(c.debut).toLocaleString('fr-FR')} au {new Date(c.fin).toLocaleString('fr-FR')}"
									>
										S'inscrire
									</button>
								</form>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
			{#if data.canManage}
				<form method="post" action="?/creerCreneau" class="stacked-form">
					<label for="debut">Début <span class="required-hint">(obligatoire)</span></label>
					<input id="debut" name="debut" type="datetime-local" required />
					<label for="fin">Fin <span class="required-hint">(obligatoire)</span></label>
					<input id="fin" name="fin" type="datetime-local" required />
					<label for="places">Places disponibles <span class="required-hint">(obligatoire)</span></label>
					<input id="places" name="placesDisponibles" type="number" min="1" required />
					<button type="submit">Créer ce créneau</button>
				</form>
			{/if}
		</section>
	{/if}

	<section aria-labelledby="h-aide">
		<h2 id="h-aide">Je peux aider</h2>
		{#if detail.aides.length > 0}
			<ul class="plain-list">
				{#each detail.aides as aide (aide.id)}
					<li>
						{memberLabel(aide.userId)} —
						<span class="status-badge" class:validated={aide.statut === "ACCEPTE"}
							>{aide.statut === "PROPOSE" ? "En attente" : aide.statut === "ACCEPTE" ? "Acceptée" : "Déclinée"}</span
						>
						{#if aide.statut === "PROPOSE" && data.canManage}
							<form method="post" action="?/repondreAide" class="inline-form">
								<input type="hidden" name="aideId" value={aide.id} />
								<input type="hidden" name="accept" value="true" />
								<button type="submit" class="small" aria-label="Accepter l'aide proposée par {memberLabel(aide.userId)}">Accepter</button>
							</form>
							<form method="post" action="?/repondreAide" class="inline-form">
								<input type="hidden" name="aideId" value={aide.id} />
								<input type="hidden" name="accept" value="false" />
								<button type="submit" class="secondary small" aria-label="Décliner l'aide proposée par {memberLabel(aide.userId)}">Décliner</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
		{#if data.isActive && !hasProposedAide && !data.canManage}
			<form method="post" action="?/proposerAide" class="inline-form">
				<button type="submit">Je peux aider sur cette tâche</button>
			</form>
		{/if}
	</section>

	<section aria-labelledby="h-nouvelles">
		<h2 id="h-nouvelles">Suivi de la tâche</h2>
		{#if detail.nouvelles.length === 0}
			<p class="hint">Aucune mise à jour pour l'instant.</p>
		{:else}
			<ul class="plain-list">
				{#each detail.nouvelles as n (n.id)}
					<li>
						<strong>{memberLabel(n.authorUserId)}</strong> — {n.texte}
						<span class="hint">({new Date(n.createdAt).toLocaleDateString("fr-FR")})</span>
					</li>
				{/each}
			</ul>
		{/if}
		{#if data.canManage}
			<form method="post" action="?/ajouterNouvelle" class="stacked-form">
				<label for="nouvelle-texte">Publier une mise à jour <span class="required-hint">(obligatoire)</span></label>
				<textarea id="nouvelle-texte" name="texte" rows="2" required></textarea>
				<button type="submit">Publier</button>
			</form>
		{/if}
	</section>
{/if}

<style>
	.breadcrumb {
		margin-bottom: 0.5rem;
	}
	.status-line {
		color: var(--color-ink-soft);
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
		max-width: 40em;
	}
	.hint {
		color: var(--color-ink-soft);
		font-size: 0.9rem;
	}
	.plain-list {
		margin: 0.4rem 0;
		padding-left: 1.2rem;
	}
	.ligne-list {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}
	.ligne-item {
		border: 1px solid var(--color-border);
		border-radius: 8px;
		background: var(--color-surface);
		padding: 0.5rem 0.8rem;
		max-width: 44em;
	}
	.ligne-texte {
		margin: 0 0 0.3rem;
	}
	.status-badge {
		display: inline-block;
		margin: 0.1rem 0.3rem 0.1rem 0;
		padding: 0.15rem 0.5rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		font-size: 0.8rem;
		color: var(--color-ink-soft);
	}
	.status-badge.validated {
		border-color: var(--color-accent);
		color: var(--color-accent-dark);
		font-weight: 600;
	}
	.stacked-form {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
		max-width: 36em;
		margin: 0.5rem 0;
	}
	.action-row {
		display: flex;
		gap: 0.5rem;
		flex-wrap: wrap;
	}
	.required-hint {
		color: var(--color-error);
		font-weight: 600;
		font-size: 0.85em;
	}
	.optional-hint {
		color: var(--color-ink-soft);
		font-size: 0.85em;
	}
	.inline-form {
		display: inline-block;
		margin: 0.2rem 0.3rem 0.2rem 0;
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
		background: transparent;
		color: var(--color-accent-dark);
		border: 1px solid var(--color-accent);
	}
	button.small {
		font-size: 0.85rem;
		padding: 0.3rem 0.6rem;
	}
	button[aria-pressed="true"] {
		outline: 2px solid var(--color-accent-dark);
		outline-offset: 2px;
	}
	select,
	input[type="text"],
	input[type="number"],
	input[type="datetime-local"],
	textarea {
		padding: 0.4rem;
		border: 1px solid var(--color-border);
		border-radius: 6px;
		font: inherit;
	}
</style>
