<script lang="ts">
	import { enhance } from "$app/forms";
	import { untrack } from "svelte";
	import type { EventDetailResponse } from "@laccord/api/contract";
	import { keepFocus } from "$lib/keepFocus";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { myResponseText, REQUESTABLE_RESPONSES, RESPONSE_LABELS } from "$lib/events";

	/**
	 * Réponse à un événement, EN UN BLOC : trois boutons larges de 64 px (« Je viens », « Peut-être », « Je ne viens pas », `aria-pressed`),
	 * une région `role="status"` qui confirme la réponse SANS déplacer le focus (le bouton activé le garde, voir keepFocus). Le nombre de
	 * personnes (accompagnants, de 1 à `personnesMax`) est un champ du MÊME formulaire, replié sous « Avec des accompagnants » : une réponse
	 * n'est jamais à moitié valide (valeur de départ = la réponse enregistrée, sinon 1). Fonctionne aussi sans JavaScript.
	 */
	let {
		event,
		message = null,
		error = null,
		action = "?/repondre",
		countsInPlaces = true,
	}: {
		event: Pick<EventDetailResponse, "maReponse" | "canRespond" | "fenetreReponse" | "statutAffiche" | "complet" | "listeAttenteActive" | "personnesMax">;
		message?: string | null;
		error?: string | null;
		action?: string;
		/** Faux pour une personne invitée sans compte : sa réponse est informative et n'occupe aucune place. */
		countsInPlaces?: boolean;
	} = $props();

	const guard = createSubmitGuard();

	// Le champ est du texte (saisie libre) ; il suit la réponse enregistrée sur le serveur quand CELLE-CI change (réponse, promotion,
	// retrait par un organisateur), jamais à chaque rendu : une saisie en cours n'est pas écrasée.
	let personnes = $state(String(untrack(() => event.maReponse?.personnes ?? 1)));
	let serverPersonnes = untrack(() => event.maReponse?.personnes ?? 1);
	$effect(() => {
		const fromServer = event.maReponse?.personnes ?? 1;
		if (fromServer !== serverPersonnes) {
			serverPersonnes = fromServer;
			personnes = String(fromServer);
		}
	});
	// « En liste d'attente » correspond au souhait « Je viens » : ce bouton reste enfoncé.
	const pressed = $derived(event.maReponse?.reponse === "EN_ATTENTE" ? "VIENT" : (event.maReponse?.reponse ?? null));
	const summary = $derived(myResponseText(event.maReponse));
	const withGuests = $derived(event.personnesMax > 1);
	const alone = $derived(!withGuests);

	const closedText = $derived.by(() => {
		if (event.canRespond) return null;
		if (event.fenetreReponse === "SANS_INSCRIPTION") return "Cet événement ne demande pas d'inscription.";
		if (event.fenetreReponse === "FERMEE") return "Les réponses sont closes : l'événement a commencé, ou la date limite de réponse est passée.";
		if (event.statutAffiche === "ANNULE") return "Cet événement est annulé : on ne peut plus y répondre.";
		return "On ne peut pas répondre à cet événement pour le moment.";
	});
</script>

<section class="reponse" aria-label="Votre réponse">
	{#if summary}<p class="current">{summary}</p>{/if}

	{#if event.canRespond}
		<form method="post" {action} use:enhance={(input) => guard.wrap(keepFocus)(input)} novalidate>
			<fieldset class="choices">
				<legend class="sr-only">Votre réponse</legend>
				<div class="buttons">
					{#each REQUESTABLE_RESPONSES as r (r)}
						<button type="submit" name="reponse" value={r} aria-pressed={pressed === r ? "true" : "false"} aria-disabled={guard.pending ? "true" : undefined} class:on={pressed === r}>
							{#if pressed === r}<span class="check" aria-hidden="true">✓</span>{/if}{RESPONSE_LABELS[r]}
						</button>
					{/each}
				</div>
			</fieldset>
			{#if alone}
				<input type="hidden" name="personnes" value="1" />
			{:else}
				<details class="guests">
					<summary>Avec des accompagnants</summary>
					<div class="field">
						<label for="personnes">Personnes, vous compris</label>
						<input id="personnes" name="personnes" type="number" inputmode="numeric" min="1" max={event.personnesMax} step="1" bind:value={personnes} />
						<p class="hint">De 1 à {event.personnesMax}.{countsInPlaces ? " Ce nombre compte dans les places." : ""}</p>
					</div>
				</details>
			{/if}
			{#if event.complet}
				<p class="hint">{event.listeAttenteActive ? "Complet : « Je viens » vous place en liste d'attente." : "Complet : « Je viens » est refusé."}</p>
			{/if}
		</form>
	{:else if closedText}
		<p class="closed">{closedText}</p>
	{/if}

	<!-- Toujours présent dans la page : une région `status` ajoutée en même temps que son texte n'est pas annoncée. -->
	<p class="status" role="status">{message ?? ""}</p>
	{#if error}<p class="field-error" role="alert">{error}</p>{/if}
</section>

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	fieldset.choices {
		border: 0;
		padding: 0;
		margin: 0 0 0.5rem;
		min-width: 0;
	}

	.reponse {
		margin: var(--space-3) 0;
	}

	.current {
		margin: 0 0 var(--space-2);
		font-weight: 600;
	}

	.guests {
		margin: 0 0 var(--space-2);
	}

	.guests > summary {
		display: flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
		color: var(--color-accent-dark);
		cursor: pointer;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-width: 20em;
		margin-bottom: 0.8rem;
	}

	label {
		font-weight: 600;
	}

	.hint {
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	input[type="number"] {
		min-height: 48px;
		padding: 0.5rem 0.7rem;
		border: 2px solid var(--color-field-border);
		border-radius: var(--radius-button);
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
		width: 8em;
	}

	.buttons {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		margin-bottom: var(--space-2);
	}

	button {
		min-height: 64px;
		padding: 0.5rem 1rem;
		border: 2px solid var(--color-accent);
		border-radius: var(--radius-button);
		background: var(--color-surface);
		color: var(--color-accent-dark);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
		overflow-wrap: break-word;
	}

	@media (min-width: 40rem) {
		.buttons {
			flex-direction: row;
		}

		button {
			flex: 1 1 0;
		}
	}

	.check {
		margin-right: 0.35em;
	}

	button.on {
		background: var(--color-accent);
		color: var(--color-accent-contrast);
	}

	.status {
		min-height: 1.5em;
		margin: 0.5rem 0 0;
		font-weight: 600;
	}

	.status:empty {
		min-height: 0;
		margin: 0;
	}

	.closed {
		margin: 0;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: var(--radius-button);
		padding: 0.6rem 0.9rem;
		margin: 0.5rem 0 0;
	}
</style>
