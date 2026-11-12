<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import type { FormState } from "$lib/formState";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import MoreOptions from "./MoreOptions.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Formulaire « Créer un projet » : UN champ visible (le nom). Pourquoi, quoi, qui, quand (tous facultatifs) sont repliés sous
	 * « Plus d'options · tous facultatifs ». Même composant et même action pour la page et la boîte.
	 */
	let {
		form,
		action,
		submit,
		cancelHref,
		oncancel,
	}: {
		form?: FormState | null;
		action?: string;
		submit?: SubmitFunction;
		cancelHref: string;
		oncancel?: () => void;
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	const guard = createSubmitGuard();
	// Rouvre le repli quand une valeur facultative a été saisie (rechargement après erreur : rien ne se perd, tout reste visible).
	const hasExtra = $derived(Boolean(form?.pourquoi || form?.quoi || form?.qui || form?.quand));
</script>

<form method="post" {action} class="add-form" novalidate use:enhance={(input) => guard.wrap(submit)(input)}>
	<StatusMessage message={form?.error} tone="error" nonce={form} id="project-error-{uid}" />
	<div class="field">
		<label class="lbl" for="name-{uid}">Nom du projet</label>
		<input
			id="name-{uid}"
			name="name"
			type="text"
			required
			autocomplete="off"
			value={form?.name ?? ""}
			aria-invalid={form?.error ? "true" : undefined}
			aria-describedby={form?.error ? `project-error-${uid}` : undefined}
			placeholder="Aménagement du centre bourg"
		/>
	</div>

	<MoreOptions summary="tous facultatifs" open={hasExtra}>
		<div class="field">
			<label class="lbl" for="pourquoi-{uid}">Pourquoi ? (facultatif)</label>
			<textarea id="pourquoi-{uid}" name="pourquoi" rows="2">{form?.pourquoi ?? ""}</textarea>
		</div>
		<div class="field">
			<label class="lbl" for="quoi-{uid}">Quoi ? (facultatif)</label>
			<textarea id="quoi-{uid}" name="quoi" rows="2">{form?.quoi ?? ""}</textarea>
		</div>
		<div class="field">
			<label class="lbl" for="qui-{uid}">Qui ? (facultatif)</label>
			<textarea id="qui-{uid}" name="qui" rows="2">{form?.qui ?? ""}</textarea>
		</div>
		<div class="field">
			<label class="lbl" for="quand-{uid}">Quand ? (facultatif)</label>
			<textarea id="quand-{uid}" name="quand" rows="2">{form?.quand ?? ""}</textarea>
		</div>
	</MoreOptions>

	<div class="actions">
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Créer le projet</button>
		<a class="btn ghost" href={cancelHref} onclick={(event) => { if (oncancel) { event.preventDefault(); oncancel(); } }}>Annuler</a>
	</div>
</form>
