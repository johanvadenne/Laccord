<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { untrack } from "svelte";
	import type { EventCategoryDto } from "@laccord/api/contract";
	import { CATEGORY_LABELS, CATEGORY_ORDER } from "$lib/events";
	import { eventDefaultsText } from "$lib/creationDefaults";
	import { defaultVisibility, EVENT_DESCRIPTION_MAX, EVENT_LIEU_MAX, EVENT_TITLE_MAX, type EventFormValues, type Visibility } from "$lib/eventForm";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import HelpButton from "./HelpButton.svelte";
	import MoreOptions from "./MoreOptions.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Formulaire d'événement (création, proposition, modification) : QUATRE champs visibles (titre, date, heure, lieu) ; description,
	 * catégorie, fin, projet, inscription (places, personnes, liste d'attente, date limite) et visibilité des participants sont sous
	 * « Plus d'options · <valeurs par défaut réelles> ». Même composant et même action dans la boîte et dans la page de repli.
	 * Date et heure sont deux champs natifs (`date`, `time`, heure de Paris) ; le serveur les recompose en une valeur de début.
	 */
	let {
		values,
		initial = null,
		projects,
		submitAction,
		submitLabel,
		cancelHref,
		error = null,
		field = null,
		nonce = undefined,
		mode = "publier",
		lockProject = false,
		submit,
		oncancel,
	}: {
		values: EventFormValues;
		/** Modification : valeurs de départ (envoyées avec le formulaire pour ne transmettre que ce qui a changé). */
		initial?: EventFormValues | null;
		projects: Array<{ id: string; name: string }>;
		submitAction: string;
		submitLabel: string;
		cancelHref: string;
		error?: string | null;
		/** Champ réellement fautif (le seul à porter `aria-invalid`). */
		field?: "titre" | "startsDate" | "lieu" | null;
		nonce?: unknown;
		/** « proposer » : un membre simple soumet à validation ; « publier » : publication directe ; « modifier ». */
		mode?: "publier" | "proposer" | "modifier";
		lockProject?: boolean;
		submit?: SubmitFunction;
		oncancel?: () => void;
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	const guard = createSubmitGuard();
	const splitLocal = (value: string): [string, string] => {
		const [date = "", time = ""] = value.split("T");
		return [date, time];
	};

	let titre = $state(untrack(() => values.titre));
	let categorie = $state<EventCategoryDto>(untrack(() => values.categorie));
	let description = $state(untrack(() => values.description));
	let lieu = $state(untrack(() => values.lieu));
	let startsDate = $state(untrack(() => splitLocal(values.startsLocal)[0]));
	let startsTime = $state(untrack(() => splitLocal(values.startsLocal)[1]));
	let endsLocal = $state(untrack(() => values.endsLocal));
	let projectId = $state(untrack(() => values.projectId));
	let inscriptionActive = $state(untrack(() => values.inscriptionActive));
	let placesMax = $state(untrack(() => values.placesMax));
	let repondreAvantLocal = $state(untrack(() => values.repondreAvantLocal));
	let listeAttenteActive = $state(untrack(() => values.listeAttenteActive));
	let visibilite = $state<Visibility>(untrack(() => values.visibilite));
	let personnesMax = $state(untrack(() => values.personnesMax));
	let visibilityTouched = $state(false);

	// Une page rechargée par le serveur (erreur sans JavaScript) rend de NOUVELLES valeurs : elles remplacent l'état local.
	let lastValues = untrack(() => values);
	$effect(() => {
		const v = values;
		if (v === lastValues) return;
		lastValues = v;
		untrack(() => {
			titre = v.titre;
			categorie = v.categorie;
			description = v.description;
			lieu = v.lieu;
			[startsDate, startsTime] = splitLocal(v.startsLocal);
			endsLocal = v.endsLocal;
			projectId = v.projectId;
			inscriptionActive = v.inscriptionActive;
			placesMax = v.placesMax;
			repondreAvantLocal = v.repondreAvantLocal;
			listeAttenteActive = v.listeAttenteActive;
			visibilite = v.visibilite;
			personnesMax = v.personnesMax;
		});
	});

	function chooseCategory() {
		// La visibilité proposée suit la catégorie tant que l'organisateur n'a pas choisi lui-même.
		if (!visibilityTouched) visibilite = defaultVisibility(categorie);
	}

	// Une saisie (ou une erreur) ne vide pas le formulaire.
	const keepInputs: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
		};
	};

	const hasError = $derived(Boolean(error));
	const errorId = `event-error-${uid}`;
	const projectName = $derived(projects.find((p) => p.id === projectId)?.name ?? null);
	const defaultsText = $derived(eventDefaultsText({ projectName, inscriptionActive, placesMax, listeAttenteActive }));
	// Une erreur qui ne vise pas un des quatre champs visibles concerne le repli : on l'ouvre pour que le message ne soit pas orphelin.
	const optionsOpen = $derived(hasError && field === null);
</script>

<form method="post" action={submitAction} class="add-form" novalidate use:enhance={(input) => guard.wrap(submit ?? keepInputs)(input)}>
	<StatusMessage message={error} tone="error" {nonce} id={errorId} />
	<input type="hidden" name="mode" value={mode} />
	{#if initial}<input type="hidden" name="initial" value={JSON.stringify(initial)} />{/if}

	<div class="field">
		<label class="lbl" for="titre-{uid}">Titre</label>
		<input
			id="titre-{uid}"
			name="titre"
			type="text"
			required
			maxlength={EVENT_TITLE_MAX}
			bind:value={titre}
			autocomplete="off"
			enterkeyhint="next"
			aria-invalid={hasError && field === "titre" ? "true" : undefined}
			aria-describedby={hasError && field === "titre" ? errorId : undefined}
		/>
	</div>

	<div class="when">
		<div class="field">
			<label class="lbl" for="date-{uid}">Date</label>
			<input
				id="date-{uid}"
				name="startsDate"
				type="date"
				required
				bind:value={startsDate}
				aria-invalid={hasError && field === "startsDate" ? "true" : undefined}
				aria-describedby={hasError && field === "startsDate" ? errorId : undefined}
			/>
		</div>
		<div class="field">
			<label class="lbl" for="heure-{uid}">Heure</label>
			<input id="heure-{uid}" name="startsTime" type="time" required bind:value={startsTime} aria-invalid={hasError && field === "startsDate" ? "true" : undefined} />
		</div>
	</div>

	<div class="field">
		<label class="lbl" for="lieu-{uid}">Lieu</label>
		<input
			id="lieu-{uid}"
			name="lieu"
			type="text"
			maxlength={EVENT_LIEU_MAX}
			bind:value={lieu}
			autocomplete="off"
			enterkeyhint="done"
			aria-invalid={hasError && field === "lieu" ? "true" : undefined}
			aria-describedby={hasError && field === "lieu" ? errorId : undefined}
		/>
	</div>

	{#if mode === "proposer"}
		<p class="hint">Un administrateur valide ensuite votre proposition.</p>
	{/if}

	<MoreOptions summary={defaultsText} open={optionsOpen}>
		<div class="field">
			<label class="lbl" for="description-{uid}">Description</label>
			<textarea id="description-{uid}" name="description" rows="4" maxlength={EVENT_DESCRIPTION_MAX} bind:value={description}></textarea>
		</div>

		<div class="field">
			<label class="lbl" for="categorie-{uid}">Catégorie</label>
			<select id="categorie-{uid}" name="categorie" bind:value={categorie} onchange={chooseCategory}>
				{#each CATEGORY_ORDER as c (c)}
					<option value={c}>{CATEGORY_LABELS[c]}</option>
				{/each}
			</select>
		</div>

		<div class="field">
			<label class="lbl" for="endsLocal-{uid}">Fin</label>
			<input id="endsLocal-{uid}" name="endsLocal" type="datetime-local" bind:value={endsLocal} />
		</div>

		<div class="field">
			<label class="lbl" for="projectId-{uid}">Projet</label>
			{#if lockProject}
				<input type="hidden" name="projectId" value={projectId} />
				<select id="projectId-{uid}" bind:value={projectId} disabled aria-describedby="projet-fixe-{uid}">
					<option value="">Tout le groupe</option>
					{#each projects as project (project.id)}
						<option value={project.id}>{project.name}</option>
					{/each}
				</select>
				<p class="hint" id="projet-fixe-{uid}">Le projet d'un événement existant ne change pas.</p>
			{:else}
				<select id="projectId-{uid}" name="projectId" bind:value={projectId}>
					<option value="">Tout le groupe</option>
					{#each projects as project (project.id)}
						<option value={project.id}>{project.name}</option>
					{/each}
				</select>
			{/if}
		</div>

		<fieldset>
			<legend class="lbl">Inscription</legend>
			<div class="check-line">
				<label class="choice">
					<input type="checkbox" name="inscriptionActive" bind:checked={inscriptionActive} />
					<span>Réponses « Je viens »</span>
				</label>
				<HelpButton id="aide-inscription-{uid}" subject="l'inscription" text="Les membres répondent « Je viens », « Peut-être » ou « Je ne viens pas ». Sans inscription, l'événement est une simple information dans l'agenda." />
			</div>
			<div class="field">
				<label class="lbl" for="placesMax-{uid}">Places</label>
				<input id="placesMax-{uid}" name="placesMax" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="5" bind:value={placesMax} disabled={!inscriptionActive} placeholder="Illimitées" />
			</div>
			<div class="field">
				<label class="lbl" for="personnesMax-{uid}">Personnes par réponse</label>
				<input id="personnesMax-{uid}" name="personnesMax" type="number" inputmode="numeric" min="1" max="20" step="1" bind:value={personnesMax} disabled={!inscriptionActive} />
			</div>
			<label class="choice">
				<input type="checkbox" name="listeAttenteActive" bind:checked={listeAttenteActive} disabled={!inscriptionActive || placesMax === ""} />
				<span>Liste d'attente</span>
			</label>
			<div class="field">
				<label class="lbl" for="repondreAvantLocal-{uid}">Répondre avant</label>
				<input id="repondreAvantLocal-{uid}" name="repondreAvantLocal" type="datetime-local" bind:value={repondreAvantLocal} disabled={!inscriptionActive} />
			</div>
		</fieldset>

		<fieldset>
			<legend class="lbl">Participants visibles</legend>
			<label class="choice">
				<input type="radio" name="visibilite" value="LISTE" bind:group={visibilite} onchange={() => (visibilityTouched = true)} />
				<span>Noms et nombre</span>
			</label>
			<label class="choice">
				<input type="radio" name="visibilite" value="NOMBRE" bind:group={visibilite} onchange={() => (visibilityTouched = true)} />
				<span>Nombre seulement</span>
			</label>
		</fieldset>
	</MoreOptions>

	<div class="actions">
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>{submitLabel}</button>
		<a
			class="btn ghost"
			href={cancelHref}
			onclick={(event) => {
				if (oncancel) {
					event.preventDefault();
					oncancel();
				}
			}}>Annuler</a
		>
	</div>
</form>

<style>
	.when {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--space-3);
	}

	@media (max-width: 20rem) {
		.when {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
