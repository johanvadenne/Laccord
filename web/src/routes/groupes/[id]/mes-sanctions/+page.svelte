<script lang="ts">
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const NIVEAU_LABELS: Record<string, string> = {
		AVERTISSEMENT: "Avertissement",
		RESTRICTION: "Restriction",
		SUSPENSION: "Suspension",
		EXCLUSION: "Exclusion",
	};

	const CONTESTATION_LABELS: Record<string, string> = {
		AUCUNE: "Non contestée",
		EN_ATTENTE: "Contestation en attente d'examen",
		MAINTENUE: "Contestation examinée : sanction maintenue",
		REDUITE: "Contestation examinée : sanction réduite",
		ANNULEE: "Contestation examinée : sanction annulée",
	};

	function formatDate(iso: string | null): string {
		if (!iso) return "—";
		return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
	}
</script>

<svelte:head>
	<title>Mes sanctions — {data.groupName} — Laccord</title>
</svelte:head>

<h1>Mes sanctions dans ce groupe</h1>
<p class="lead">Groupe : <strong>{data.groupName}</strong></p>

{#if !data.isMember}
	<p class="field-error" role="status">Vous n'êtes pas membre de ce groupe.</p>
{:else}
	{#if form && "error" in form && form.error}
		<p class="field-error" role="alert">{form.error}</p>
	{/if}

	{#if data.sanctions.length === 0}
		<p class="empty">Vous n'avez reçu aucune sanction dans ce groupe.</p>
	{:else}
		<ul class="sanction-list">
			{#each data.sanctions as sanction (sanction.id)}
				<li class="sanction-card">
					<p class="niveau">{NIVEAU_LABELS[sanction.niveau] ?? sanction.niveau}</p>
					<p>Motif : {sanction.motif}</p>
					{#if sanction.dureeJours}<p class="hint">Durée : {sanction.dureeJours} jour{sanction.dureeJours === 1 ? "" : "s"}</p>{/if}
					<p class="hint">Appliquée le {formatDate(sanction.createdAt)}{sanction.expireAt ? ` · se termine le ${formatDate(sanction.expireAt)}` : ""}</p>
					<p class="status-badge">{CONTESTATION_LABELS[sanction.contestationStatut] ?? sanction.contestationStatut}</p>
					{#if sanction.contestationReponse}
						<p class="hint">Réponse de l'administrateur : {sanction.contestationReponse}</p>
					{/if}

					{#if sanction.contestationStatut === "AUCUNE"}
						{#if form && "contested" in form && form.contested === sanction.id}
							<p class="confirmation" role="status">Votre contestation a bien été enregistrée.</p>
						{:else}
							<form method="post" action="?/contester" class="stacked-form">
								<input type="hidden" name="sanctionId" value={sanction.id} />
								<label for="commentaire-{sanction.id}"
									>Contester cette sanction <span class="required-hint">(commentaire obligatoire, une seule fois)</span></label
								>
								<textarea id="commentaire-{sanction.id}" name="commentaire" rows="2" required></textarea>
								<button type="submit" class="secondary">Envoyer ma contestation</button>
							</form>
						{/if}
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
{/if}

<p><a class="standalone-link" href="/groupes/{data.groupId}/projets">Revenir au groupe</a></p>

<style>
	.lead {
		color: var(--color-ink-soft);
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
		max-width: 36em;
	}

	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
	}

	.empty {
		color: var(--color-ink-soft);
		border: 1px dashed var(--color-border);
		border-radius: 8px;
		padding: 1.25rem;
	}

	.sanction-list {
		list-style: none;
		padding: 0;
		margin: 1rem 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.sanction-card {
		border: 1px solid var(--color-border);
		border-radius: 10px;
		background: var(--color-surface);
		padding: 1rem;
	}

	.niveau {
		font-weight: 700;
		margin: 0 0 0.3rem;
	}

	.hint {
		color: var(--color-ink-soft);
		font-size: 0.9rem;
	}

	.status-badge {
		display: inline-block;
		margin: 0.4rem 0;
		padding: 0.15rem 0.5rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		font-size: 0.8rem;
	}

	.stacked-form {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-width: 32em;
		margin: 0.5rem 0 0;
	}

	label {
		font-weight: 600;
	}

	.required-hint {
		font-weight: 400;
		color: var(--color-ink-soft);
		font-size: 0.85em;
	}

	textarea {
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--color-border);
		border-radius: 6px;
		font-size: 0.95rem;
		font-family: inherit;
		background: var(--color-surface);
	}

	button {
		align-self: flex-start;
		padding: 0.5rem 0.9rem;
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}

	button.secondary {
		background: var(--color-surface);
		color: var(--color-ink);
		border: 1px solid var(--color-accent);
	}

	button.secondary:hover {
		background: var(--color-paper);
	}
</style>
