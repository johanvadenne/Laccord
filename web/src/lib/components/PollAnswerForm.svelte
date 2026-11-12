<script lang="ts">
	import { enhance } from "$app/forms";
	import type { PollDetailResponse } from "@laccord/api/contract";
	import { keepFocus } from "$lib/keepFocus";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { optionText, rowLabel, VALUE_LABELS, VALUE_ORDER } from "$lib/polls";

	// Réponse à un sondage.
	// - Question à choix : un groupe `fieldset` / `legend` de boutons radio (cases à cocher si plusieurs réponses sont possibles).
	// - Sondage de dates : un VRAI tableau (légende, en-têtes de colonnes Oui / Si besoin / Non, en-tête de ligne = la date) ;
	//   chaque bouton radio porte un nom complet (« samedi 14 novembre, 18 h : Oui ») et les trois d'une ligne forment un groupe.
	// - L'état est annoncé par une région `role="status"` toujours présente, sans déplacer le focus (keepFocus).
	// - Fonctionne sans JavaScript : un formulaire HTML classique.
	let {
		sondage,
		now,
		message = null,
		error = null,
		action = "?/repondre",
	}: {
		/** Seuls ces champs servent : la page d'une personne invitée (sans compte) fournit la même forme. */
		sondage: Pick<PollDetailResponse, "format" | "multiple" | "options" | "monChoix" | "aRepondu" | "canRespond">;
		now: Date;
		message?: string | null;
		error?: string | null;
		action?: string;
	} = $props();

	const chosen = $derived(new Map((sondage.monChoix ?? []).map((l) => [l.optionId, l.valeur])));
	const answered = $derived(sondage.aRepondu);
	const submitLabel = $derived(answered ? "Modifier ma réponse" : "Répondre");
	// Double clic : le second envoi est annulé tant que le premier n'est pas traité.
	const guard = createSubmitGuard();
</script>

<section class="reponse" aria-label="Votre réponse">

	{#if sondage.canRespond}
		<form method="post" {action} use:enhance={(input) => guard.wrap(keepFocus)(input)}>
			{#if sondage.format === "CHOIX"}
				<fieldset>
					<legend>{sondage.multiple ? "Une ou plusieurs réponses" : "Une réponse"}</legend>
					{#each sondage.options as option, index (option.id)}
						<label class="choice">
							<input
								type={sondage.multiple ? "checkbox" : "radio"}
								name="choix"
								value={option.id}
								checked={chosen.has(option.id)}
								aria-invalid={error && index === 0 ? "true" : undefined}
								aria-describedby={error && index === 0 ? "reponse-erreur" : undefined}
							/>
							<span class="choice-text" data-ugc>{optionText(option, now)}</span>
						</label>
					{/each}
				</fieldset>
			{:else}
				<!-- Tableau de données : si l'écran est trop étroit (zoom), le tableau défile dans sa zone, la page ne déborde jamais. -->
				<!-- svelte-ignore a11y_no_noninteractive_tabindex : zone défilante focalisable pour le clavier (WCAG 2.1.1) -->
				<fieldset class="dates-set">
				<legend class="sr-only">Votre disponibilité pour chaque date</legend>
				<div class="table-scroll" role="region" aria-label="Tableau de vos réponses par date" tabindex="0">
				<table class="dates">
					<caption>Votre disponibilité pour chaque date</caption>
					<thead>
						<tr>
							<th scope="col">Date</th>
							{#each VALUE_ORDER as value (value)}
								<th scope="col" class="value-col">{VALUE_LABELS[value]}</th>
							{/each}
						</tr>
					</thead>
					<tbody>
						{#each sondage.options as option (option.id)}
							<tr>
								<th scope="row">
									<input type="hidden" name="date" value={option.id} />
									{optionText(option, now)}
								</th>
								{#each VALUE_ORDER as value (value)}
									<td>
										<label class="cell">
											<input
												type="radio"
												name="valeur_{option.id}"
												{value}
												checked={chosen.get(option.id) === value}
												aria-label={rowLabel(option, VALUE_LABELS[value], now)}
												required={value === VALUE_ORDER[0]}
											/>
										</label>
									</td>
								{/each}
							</tr>
						{/each}
					</tbody>
				</table>
				</div>
				</fieldset>
			{/if}
			<div class="actions">
				<button type="submit" aria-disabled={guard.pending ? "true" : undefined}>{submitLabel}</button>
			</div>
		</form>
	{:else}
		<p class="closed">Ce sondage est terminé : on ne peut plus répondre.</p>
		{#if answered}<p class="current">Vous aviez répondu.</p>{/if}
	{/if}

	<!-- Toujours présent dans la page : une région `status` ajoutée en même temps que son texte n'est pas annoncée. -->
	<p class="status" role="status">{message ?? ""}</p>
	{#if error}<p class="field-error" id="reponse-erreur" role="alert">{error}</p>{/if}
</section>

<style>
	fieldset.dates-set {
		border: 0;
		padding: 0;
		margin: 0 0 0.75rem;
		min-width: 0;
	}

	fieldset.dates-set legend {
		font-weight: 600;
		padding: 0;
		margin-bottom: 0.4rem;
	}

	.reponse {
		margin: 1rem 0;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	fieldset {
		border: 1px solid var(--color-border);
		border-radius: 10px;
		background: var(--color-surface);
		padding: 0.5rem 0.75rem 0.75rem;
		margin: 0;
	}

	legend {
		font-weight: 700;
		padding: 0 0.25rem;
	}


	.choice {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 56px;
		padding: 0.25rem 0.25rem;
		cursor: pointer;
		overflow-wrap: break-word;
	}

	.choice input {
		width: 24px;
		height: 24px;
		flex: none;
		accent-color: var(--color-accent);
	}

	.choice-text {
		min-width: 0;
	}

	.table-scroll {
		overflow-x: auto;
		max-width: 100%;
	}

	table.dates {
		width: 100%;
		border-collapse: collapse;
		background: var(--color-surface);
		border: 1px solid var(--color-border);
		border-radius: 10px;
	}

	caption {
		text-align: left;
		font-weight: 700;
		padding: 0.25rem 0 0.5rem;
	}

	th,
	td {
		border-top: 1px solid var(--color-border);
		padding: 0.25rem 0.4rem;
		text-align: center;
	}

	thead th {
		border-top: none;
		font-size: 0.9rem;
	}

	th[scope="row"] {
		text-align: left;
		font-weight: 600;
		overflow-wrap: break-word;
		min-width: 0;
	}

	.value-col {
		width: 3.6rem;
	}

	.cell {
		display: flex;
		align-items: center;
		justify-content: center;
		position: relative;
		min-width: 44px;
		min-height: 44px;
		cursor: pointer;
	}

	.cell input {
		width: 24px;
		height: 24px;
		accent-color: var(--color-accent);
		margin: 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
		margin-top: 0.75rem;
	}

	.current,
	.closed {
		color: var(--color-ink-soft);
		margin: 0.25rem 0;
	}

	.status {
		min-height: 1.4em;
		margin: 0.5rem 0 0;
		font-weight: 600;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 8px;
		padding: 0.6rem 0.9rem;
		margin: 0.5rem 0 0;
	}

	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.35rem;
		min-height: 48px;
		padding: 0.4rem 1rem;
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		font-weight: 600;
		cursor: pointer;
	}

	button:disabled {
		opacity: 0.6;
		cursor: not-allowed;
	}
</style>
