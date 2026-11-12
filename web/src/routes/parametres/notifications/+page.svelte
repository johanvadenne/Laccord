<script lang="ts">
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const CANAL_LABELS: Record<string, string> = {
		TOUTES: "Toutes",
		IMPORTANTES: "Importantes seulement",
		AUCUNE: "Aucune",
	};

	const MODE_LABELS: Record<string, string> = {
		DEFAUT: "Suivre la préférence générale",
		IMPORTANTES: "Importantes seulement (pour ce groupe)",
		AUCUNE: "Aucune (pour ce groupe)",
	};

	const actionError = $derived(form && "error" in form ? form.error : null);
</script>

<svelte:head>
	<title>Préférences de notifications — Laccord</title>
</svelte:head>

<h1>Notifications</h1>
<p class="hint">
	Le centre de notifications garde toujours l'historique de tous les événements qui vous concernent, quelles que
	soient vos préférences ci-dessous : elles ne gouvernent que l'envoi d'e-mails.
</p>

{#if actionError}
	<p class="field-error" role="alert">{actionError}</p>
{/if}

<section aria-labelledby="h-general">
	<h2 id="h-general">Préférence générale</h2>
	{#if form && "generalUpdated" in form}
		<p class="confirmation" role="status">Préférence générale enregistrée.</p>
	{/if}
	<form method="post" action="?/setGeneral" class="inline-form">
		<label for="canalEmail">E-mail</label>
		<select id="canalEmail" name="canalEmail">
			{#each Object.entries(CANAL_LABELS) as [value, label] (value)}
				<option {value} selected={data.general === value}>{label}</option>
			{/each}
		</select>
		<button type="submit">Enregistrer</button>
	</form>
</section>

<section aria-labelledby="h-bientot">
	<h2 id="h-bientot">Bientôt disponible</h2>
	<p class="hint">
		Les notifications push, le résumé périodique et les heures calmes ne sont pas encore disponibles : aucun réglage n'est proposé pour l'instant.
	</p>
</section>

<section aria-labelledby="h-groupes">
	<h2 id="h-groupes">Par groupe</h2>
	<p class="hint">Une surcharge ponctuelle pour un groupe précis où vous êtes moins actif, par exemple.</p>
	{#if data.groups.length === 0}
		<p class="hint">Vous n'êtes membre d'aucun groupe pour l'instant.</p>
	{:else}
		<ul class="group-list">
			{#each data.groups as group (group.groupId)}
				<li class="group-item" id={`groupe-${group.groupId}`} tabindex="-1">
					{#if form && "groupUpdated" in form && form.groupUpdated === group.groupId}
						<p class="confirmation" role="status">Préférence enregistrée pour {group.groupName}.</p>
					{/if}
					<form method="post" action="?/setGroup" class="inline-form">
						<input type="hidden" name="groupId" value={group.groupId} />
						<label for={`mode-${group.groupId}`}>{group.groupName}</label>
						<select id={`mode-${group.groupId}`} name="mode">
							{#each Object.entries(MODE_LABELS) as [value, label] (value)}
								<option {value} selected={group.mode === value}>{label}</option>
							{/each}
						</select>
						<button type="submit">Enregistrer</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.hint {
		color: var(--color-ink-soft);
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

	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.4rem 0.7rem;
		max-width: 36em;
		font-size: 0.9rem;
	}

	section {
		margin-top: 2rem;
	}

	.inline-form {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex-wrap: wrap;
		margin: 0.5rem 0;
	}

	label {
		font-weight: 600;
		min-width: 10em;
	}

	select {
		padding: 0.4rem 0.6rem;
		border: 1px solid var(--color-border);
		border-radius: 6px;
		font-family: inherit;
		background: var(--color-surface);
	}

	button {
		padding: 0.4rem 0.8rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}

	.group-list {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	.group-item {
		border: 1px solid var(--color-border);
		border-radius: 8px;
		padding: 0.6rem 0.9rem;
		background: var(--color-surface);
	}
</style>
