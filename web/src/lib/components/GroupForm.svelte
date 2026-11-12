<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import type { FormState } from "$lib/formState";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import HelpButton from "./HelpButton.svelte";
	import MoreOptions from "./MoreOptions.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Formulaire « Créer un groupe » : UN champ visible (le nom). Le type (R-250 : « Village » actif, les autres « Bientôt disponible »)
	 * est replié sous « Plus d'options ». Le même composant sert la page `/groupes/nouveau` et la boîte « Ajouter » : même action serveur,
	 * même message d'erreur (`role="alert"`, focus sur le message), saisie conservée.
	 */
	let {
		form,
		action,
		submit,
		cancelHref = "/groupes",
		oncancel,
	}: {
		form?: FormState | null;
		/** Adresse de l'action (la boîte poste vers la page de repli) ; absente = page courante. */
		action?: string;
		submit?: SubmitFunction;
		cancelHref?: string;
		oncancel?: () => void;
	} = $props();

	// R-250 : un seul type actif en V1 ; les autres sont affichés mais désactivés.
	const TYPES = [
		{ value: "village", label: "Village", description: "Débattre et décider entre habitants", available: true },
		{ value: "association", label: "Association", description: "Gérer les adhérents, les votes et les assemblées", available: false },
		{ value: "vacances", label: "Vacances", description: "Organiser un voyage à plusieurs", available: false },
		{ value: "personnalise", label: "Personnalisé", description: "Choisir soi-même les fonctionnalités", available: false },
	] as const;

	let type = $state<string>("village");
	const uid = Math.random().toString(36).slice(2, 8);
	// Double clic : le second envoi est annulé tant que le premier n'est pas traité (un seul groupe créé).
	const guard = createSubmitGuard();
</script>

<form method="post" {action} class="add-form" novalidate use:enhance={(input) => guard.wrap(submit)(input)}>
	<!-- Le focus d'une erreur va au champ fautif (FormErrorFocus sur la page, la boîte dans la boîte) ; `nonce` ré-annonce une erreur répétée. -->
	<StatusMessage message={form?.error} tone="error" nonce={form} id="group-error-{uid}" />
	<div class="field">
		<label class="lbl" for="name-{uid}">Nom du groupe</label>
		<input
			id="name-{uid}"
			name="name"
			type="text"
			required
			autocomplete="off"
			value={form?.name ?? ""}
			aria-invalid={form?.error ? "true" : undefined}
			aria-describedby={form?.error ? `group-error-${uid}` : `hint-${uid}`}
			placeholder="Village de Saint-X"
		/>
		<div class="hint" id="hint-{uid}">
			Vous en serez l'administrateur.
			<HelpButton id="aide-groupe-{uid}" subject="les groupes de village" text="Un groupe de village créé ici est un groupe d'habitants, non certifié." />
		</div>
	</div>

	<MoreOptions summary="Type : village">
		<fieldset class="types">
			<legend class="lbl">Type de groupe</legend>
			{#each TYPES as option (option.value)}
				<label class="type" class:disabled={!option.available}>
					<input type="radio" name="type" value={option.value} bind:group={type} disabled={!option.available} aria-describedby="type-{uid}-{option.value}" />
					<span class="type-text">
						<span class="type-name">{option.label}</span>
						<span class="type-desc" id="type-{uid}-{option.value}">{option.description}{#if !option.available}<strong> · Bientôt disponible</strong>{/if}</span>
					</span>
				</label>
			{/each}
		</fieldset>
	</MoreOptions>

	<div class="actions">
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Créer le groupe</button>
		<a class="btn ghost" href={cancelHref} onclick={(event) => { if (oncancel) { event.preventDefault(); oncancel(); } }}>Annuler</a>
	</div>
</form>

<style>
	.types {
		border: 0;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-width: 0;
	}

	.type {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		min-height: 44px;
		padding: var(--space-2) var(--space-3);
		border: 2px solid var(--color-border);
		border-radius: var(--radius-button);
	}

	.type.disabled {
		color: var(--color-ink-soft);
	}

	.type-text {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.type-name {
		font-weight: 600;
	}

	.type-desc {
		font-size: var(--text-small);
		color: var(--color-ink-soft);
		overflow-wrap: break-word;
	}
</style>
