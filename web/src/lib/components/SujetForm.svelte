<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import type { FormState } from "$lib/formState";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Formulaire « Proposer un sujet » : titre et description (obligatoire côté API, donc visible, sans valeur par défaut inventée).
	 * Un troisième champ, le projet (liste), n'apparaît que si la boîte est ouverte depuis le groupe ET qu'il y a plusieurs projets ouverts.
	 * La phrase de validation n'est montrée qu'à un membre simple (`needsValidation`). Même composant et même action pour la page et la boîte.
	 */
	let {
		form,
		action,
		submit,
		cancelHref,
		oncancel,
		needsValidation = false,
		projects = [],
		projectId = $bindable(""),
	}: {
		form?: FormState | null;
		action?: string;
		submit?: SubmitFunction;
		cancelHref: string;
		oncancel?: () => void;
		needsValidation?: boolean;
		/** Projets proposés dans la liste ; la liste n'apparaît qu'avec au moins deux projets. */
		projects?: Array<{ id: string; name: string }>;
		projectId?: string;
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	const guard = createSubmitGuard();
	// Un message sans champ désigné (refus de l'API) se rattache au titre, premier champ ; sinon au champ réellement fautif.
	const faulty = $derived(form?.error ? (form.field ?? "title") : null);
	const errorId = $derived(form?.error ? `sujet-error-${uid}` : "");
	const validationId = $derived(needsValidation ? `validation-${uid}` : "");
	const titleDescribedBy = $derived([faulty === "title" ? errorId : "", validationId].filter(Boolean).join(" ") || undefined);
	const descriptionDescribedBy = $derived([faulty === "description" ? errorId : "", validationId].filter(Boolean).join(" ") || undefined);
</script>

<form method="post" {action} class="add-form" novalidate use:enhance={(input) => guard.wrap(submit)(input)}>
	<StatusMessage message={form?.error} tone="error" nonce={form} id="sujet-error-{uid}" />
	<p class="hint">Tous les champs sont obligatoires.</p>
	{#if projects.length > 1}
		<div class="field">
			<label class="lbl" for="projet-{uid}">Projet</label>
			<select id="projet-{uid}" name="projet" bind:value={projectId}>
				{#each projects as project (project.id)}
					<option value={project.id}>{project.name}</option>
				{/each}
			</select>
		</div>
	{/if}
	<div class="field">
		<label class="lbl" for="title-{uid}">Titre du sujet</label>
		<input
			id="title-{uid}"
			name="title"
			type="text"
			required
			autocomplete="off"
			value={form?.title ?? ""}
			aria-invalid={form?.error && form.field === "title" ? "true" : undefined}
			aria-describedby={titleDescribedBy}
			placeholder="Faut-il une zone d'apiculture près du lac ?"
		/>
	</div>
	<div class="field">
		<label class="lbl" for="description-{uid}">Description</label>
		<textarea
			id="description-{uid}"
			name="description"
			rows="4"
			required
			aria-invalid={form?.error && form.field === "description" ? "true" : undefined}
			aria-describedby={descriptionDescribedBy}>{form?.description ?? ""}</textarea>
		{#if needsValidation}
			<p class="hint" id="validation-{uid}">Votre proposition sera d'abord soumise à validation.</p>
		{/if}
	</div>
	<div class="actions">
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Proposer le sujet</button>
		<a class="btn ghost" href={cancelHref} onclick={(event) => { if (oncancel) { event.preventDefault(); oncancel(); } }}>Annuler</a>
	</div>
</form>
