<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { onMount, tick, untrack } from "svelte";
	import type { PollFormatDto } from "@laccord/api/contract";
	import { POLL_MAX_OPTIONS, POLL_MIN_OPTIONS, POLL_OPTION_MAX, POLL_QUESTION_MAX, type PollFormValues } from "$lib/pollForm";
	import { pollDefaultsText } from "$lib/creationDefaults";
	import { DEFAULT_ANON_MIN } from "$lib/polls";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import HelpButton from "./HelpButton.svelte";
	import Icon from "./Icon.svelte";
	import MoreOptions from "./MoreOptions.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Formulaire de sondage (boîte ou page) : TROIS champs visibles (question, deux réponses) ; « Ajouter une réponse » (script) jusqu'au
	 * maximum de l'API ; sans script, les réponses 3 et suivantes sont dans un `<details>`. Type (choix ou dates), réponses multiples,
	 * anonymat, visibilité des résultats, durée et projet sont sous « Plus d'options · <valeurs par défaut réelles> ». Un sondage de dates
	 * montre ses lignes de dates à la place des réponses (script) ou sous « Plus d'options » (sans script, où rien ne peut basculer).
	 */
	let {
		values,
		projects,
		submitAction = "?/enregistrer",
		cancelHref,
		error = null,
		field = null,
		nonce = undefined,
		defaultDays = 3,
		anonMin = DEFAULT_ANON_MIN,
		submit,
		oncancel,
	}: {
		values: PollFormValues;
		projects: Array<{ id: string; name: string }>;
		submitAction?: string;
		cancelHref: string;
		error?: string | null;
		/** Champ réellement fautif (le seul à porter `aria-invalid`). */
		field?: "question" | "option" | null;
		nonce?: unknown;
		defaultDays?: number;
		/** Nombre minimal de répondants du groupe pour publier les résultats d'un sondage anonyme. */
		anonMin?: number;
		submit?: SubmitFunction;
		oncancel?: () => void;
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	const guard = createSubmitGuard();
	let keySeed = 0;
	const nextKey = () => (keySeed += 1);

	let question = $state(untrack(() => values.question));
	let format = $state<PollFormatDto>(untrack(() => values.format));
	let multiple = $state(untrack(() => values.multiple));
	let anonyme = $state(untrack(() => values.anonyme));
	let apresReponse = $state(untrack(() => values.resultatsApresReponse));
	let dureeJours = $state(untrack(() => values.dureeJours));
	let projectId = $state(untrack(() => values.projectId));
	let options = $state(untrack(() => values.options.map((value) => ({ key: nextKey(), value }))));
	let dates = $state(untrack(() => values.dates.map((d) => ({ key: nextKey(), debut: d.debut, fin: d.fin }))));
	let status = $state("");
	let hydrated = $state(false);
	// Les réglages proposés suivent le type de sondage tant que l'auteur n'a pas choisi lui-même.
	let modeTouched = $state(false);

	onMount(() => {
		hydrated = true;
		// Avec le script, deux réponses suffisent au départ (« Ajouter une réponse » fait le reste) : les champs vides en trop disparaissent.
		options = options.filter((o, index) => index < POLL_MIN_OPTIONS || o.value.trim() !== "");
	});

	// Une page rechargée par le serveur (erreur sans JavaScript) rend de NOUVELLES valeurs : elles remplacent l'état local.
	let lastValues = untrack(() => values);
	$effect(() => {
		const v = values;
		if (v === lastValues) return;
		lastValues = v;
		untrack(() => {
			question = v.question;
			format = v.format;
			multiple = v.multiple;
			anonyme = v.anonyme;
			apresReponse = v.resultatsApresReponse;
			dureeJours = v.dureeJours;
			projectId = v.projectId;
			options = v.options.map((value) => ({ key: nextKey(), value }));
			dates = v.dates.map((d) => ({ key: nextKey(), debut: d.debut, fin: d.fin }));
		});
	});

	function chooseFormat(next: PollFormatDto) {
		format = next;
		if (!modeTouched) {
			anonyme = next === "CHOIX";
			apresReponse = next === "DATES";
		}
	}

	function chooseAnonymat(next: boolean) {
		modeTouched = true;
		anonyme = next;
		// Anonyme : résultats à la fin seulement (sinon deux consultations successives permettraient de deviner une réponse).
		if (next) apresReponse = false;
	}

	async function focusAfterTick(id: string) {
		await tick();
		document.getElementById(id)?.focus();
	}

	function addOption() {
		if (options.length >= POLL_MAX_OPTIONS) return;
		const key = nextKey();
		options = [...options, { key, value: "" }];
		status = `Réponse ${options.length} ajoutée.`;
		void focusAfterTick(`option-${uid}-${key}`);
	}

	function removeOption(index: number) {
		if (options.length <= POLL_MIN_OPTIONS) return;
		const target = options[index + 1] ?? options[index - 1];
		options = options.filter((_, i) => i !== index);
		status = `Réponse ${index + 1} supprimée. Il reste ${options.length} réponses.`;
		void focusAfterTick(target ? `option-${uid}-${target.key}` : `ajouter-option-${uid}`);
	}

	function addDate() {
		if (dates.length >= POLL_MAX_OPTIONS) return;
		const key = nextKey();
		dates = [...dates, { key, debut: "", fin: "" }];
		status = `Date ${dates.length} ajoutée.`;
		void focusAfterTick(`debut-${uid}-${key}`);
	}

	function removeDate(index: number) {
		if (dates.length <= POLL_MIN_OPTIONS) return;
		const target = dates[index + 1] ?? dates[index - 1];
		dates = dates.filter((_, i) => i !== index);
		status = `Date ${index + 1} supprimée. Il reste ${dates.length} dates.`;
		void focusAfterTick(target ? `debut-${uid}-${target.key}` : `ajouter-date-${uid}`);
	}

	// Une erreur ne vide pas le formulaire.
	const keepInputs: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
		};
	};

	const hasError = $derived(Boolean(error));
	const errorId = `poll-error-${uid}`;
	// Premier champ de réponse vide (sinon le premier) : celui que désigne « Proposez au moins 2 réponses ».
	const faultyOption = $derived(options.findIndex((o) => o.value.trim() === "") >= 0 ? options.findIndex((o) => o.value.trim() === "") : 0);
	const defaultsText = $derived(pollDefaultsText({ format, multiple, anonyme, dureeJours, defaultDays }));
	const optionsOpen = $derived(hasError && field === null);
	// Script : le bloc du type choisi, dans le corps du formulaire. Sans script, les réponses sont dans le corps et les dates sous « Plus d'options ».
	const datesInBody = $derived(hydrated && format === "DATES");
	const choixInBody = $derived(!hydrated || format === "CHOIX");
	const datesInOptions = $derived(!hydrated);
</script>

{#snippet datesBlock()}
	<fieldset class="list" data-testid="bloc-dates">
		<legend class="lbl">Dates proposées</legend>
		{#each dates as date, index (date.key)}
			<div class="date-line">
				<div class="field">
					<label class="lbl" for="debut-{uid}-{date.key}">Date {index + 1}, début</label>
					<input id="debut-{uid}-{date.key}" name="dateDebut" type="datetime-local" bind:value={date.debut} />
				</div>
				<div class="field">
					<label class="lbl" for="fin-{uid}-{date.key}">Date {index + 1}, fin</label>
					<input id="fin-{uid}-{date.key}" name="dateFin" type="datetime-local" bind:value={date.fin} />
				</div>
				{#if hydrated && dates.length > POLL_MIN_OPTIONS}
					<button type="button" class="btn secondary small" onclick={() => removeDate(index)} aria-label="Supprimer la date {index + 1}">
						<Icon name="x" size={16} /> Supprimer
					</button>
				{/if}
			</div>
		{/each}
		{#if hydrated}
			<button type="button" id="ajouter-date-{uid}" class="btn secondary small" onclick={addDate} disabled={dates.length >= POLL_MAX_OPTIONS}>
				<Icon name="plus" size={16} /> Ajouter une date
			</button>
		{/if}
	</fieldset>
{/snippet}

<form method="post" action={submitAction} class="add-form" novalidate use:enhance={(input) => guard.wrap(submit ?? keepInputs)(input)}>
	<StatusMessage message={error} tone="error" {nonce} id={errorId} />

	<div class="field">
		<label class="lbl" for="question-{uid}">Question</label>
		<input
			id="question-{uid}"
			name="question"
			type="text"
			required
			maxlength={POLL_QUESTION_MAX}
			bind:value={question}
			autocomplete="off"
			enterkeyhint="next"
			aria-invalid={hasError && field === "question" ? "true" : undefined}
			aria-describedby={hasError && field === "question" ? errorId : undefined}
		/>
	</div>

	{#if choixInBody}
		<fieldset class="list" data-testid="bloc-choix">
			<legend class="lbl">Réponses</legend>
			{#each options as option, index (option.key)}
				{#if hydrated || index < POLL_MIN_OPTIONS}
					<div class="line">
						<label class="lbl sr-label" for="option-{uid}-{option.key}">Réponse {index + 1}</label>
						<div class="line-controls">
							<input
								id="option-{uid}-{option.key}"
								name="option"
								type="text"
								maxlength={POLL_OPTION_MAX}
								bind:value={option.value}
								autocomplete="off"
								enterkeyhint={index === options.length - 1 ? "done" : "next"}
								aria-invalid={hasError && field === "option" && index === faultyOption ? "true" : undefined}
								aria-describedby={hasError && field === "option" && index === faultyOption ? errorId : undefined}
							/>
							{#if hydrated && options.length > POLL_MIN_OPTIONS && index >= POLL_MIN_OPTIONS}
								<button type="button" class="btn secondary small" onclick={() => removeOption(index)} aria-label="Supprimer la réponse {index + 1}">
									<Icon name="x" size={16} /> <span class="btn-text">Supprimer</span>
								</button>
							{/if}
						</div>
					</div>
				{/if}
			{/each}
			{#if hydrated}
				<button type="button" id="ajouter-option-{uid}" class="btn secondary small" onclick={addOption} disabled={options.length >= POLL_MAX_OPTIONS}>
					<Icon name="plus" size={16} /> Ajouter une réponse
				</button>
			{:else if options.length > POLL_MIN_OPTIONS}
				<details class="more-answers">
					<summary>Plus de réponses</summary>
					{#each options as option, index (option.key)}
						{#if index >= POLL_MIN_OPTIONS}
							<div class="line">
								<label class="lbl sr-label" for="option-{uid}-{option.key}">Réponse {index + 1}</label>
								<input id="option-{uid}-{option.key}" name="option" type="text" maxlength={POLL_OPTION_MAX} bind:value={option.value} autocomplete="off" />
							</div>
						{/if}
					{/each}
				</details>
			{/if}
		</fieldset>
	{/if}

	{#if datesInBody}{@render datesBlock()}{/if}

	<!-- Toujours présent dans la page : une région `status` ajoutée en même temps que son texte n'est pas annoncée. -->
	<p class="status" role="status">{status}</p>

	<MoreOptions summary={defaultsText} open={optionsOpen}>
		<fieldset>
			<legend class="lbl">Type</legend>
			<label class="choice">
				<input type="radio" name="format" value="CHOIX" checked={format === "CHOIX"} onchange={() => chooseFormat("CHOIX")} />
				<span>Question à choix</span>
			</label>
			<label class="choice">
				<input type="radio" name="format" value="DATES" checked={format === "DATES"} onchange={() => chooseFormat("DATES")} />
				<span>Sondage de dates</span>
			</label>
		</fieldset>

		{#if datesInOptions}{@render datesBlock()}{/if}

		<label class="choice">
			<input type="checkbox" name="multiple" bind:checked={multiple} />
			<span>Plusieurs réponses</span>
		</label>

		<fieldset>
			<legend class="lbl">Anonymat</legend>
			<label class="choice">
				<input type="radio" name="anonymat" value="ANONYME" checked={anonyme} onchange={() => chooseAnonymat(true)} />
				<span>Anonyme</span>
			</label>
			<label class="choice">
				<input type="radio" name="anonymat" value="NOMINATIF" checked={!anonyme} onchange={() => chooseAnonymat(false)} />
				<span>Nominatif</span>
			</label>
			<div class="check-line">
				<HelpButton id="aide-anonymat-{uid}" subject="l'anonymat" text="Anonyme : personne ne voit qui a répondu quoi, et les résultats s'affichent à la fin, à partir de {anonMin} répondants. Nominatif : les administrateurs et modérateurs voient les réponses." />
			</div>
		</fieldset>

		<fieldset>
			<legend class="lbl">Résultats visibles</legend>
			<label class="choice">
				<input type="radio" name="visibilite" value="APRES" checked={apresReponse && !anonyme} disabled={anonyme} onchange={() => (apresReponse = true)} />
				<span>Après ma réponse</span>
			</label>
			<label class="choice">
				<input type="radio" name="visibilite" value="FIN" checked={!apresReponse || anonyme} onchange={() => (apresReponse = false)} />
				<span>À la fin</span>
			</label>
		</fieldset>

		<div class="field">
			<label class="lbl" for="dureeJours-{uid}">Durée en jours</label>
			<input id="dureeJours-{uid}" name="dureeJours" type="number" inputmode="numeric" min="1" max="90" step="1" bind:value={dureeJours} placeholder={String(defaultDays)} />
		</div>

		<div class="field">
			<label class="lbl" for="projectId-{uid}">Projet</label>
			<select id="projectId-{uid}" name="projectId" bind:value={projectId}>
				<option value="">Tout le groupe</option>
				{#each projects as project (project.id)}
					<option value={project.id}>{project.name}</option>
				{/each}
			</select>
		</div>
	</MoreOptions>

	<div class="actions">
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Publier</button>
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
	.line-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.line-controls input {
		flex: 1 1 12rem;
		min-width: 0;
	}

	.line {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	/* L'étiquette « Réponse N » reste lue par les lecteurs d'écran ; la légende « Réponses » suffit à l'œil. */
	.sr-label {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	.date-line {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding-bottom: var(--space-3);
		border-bottom: 1px solid var(--color-border);
	}

	.more-answers {
		margin-top: var(--space-2);
	}

	.more-answers > summary {
		min-height: 44px;
		display: flex;
		align-items: center;
		font-weight: 600;
		color: var(--color-accent-dark);
		cursor: pointer;
	}

	.status {
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

</style>
