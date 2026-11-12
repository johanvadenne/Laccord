<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { tick, untrack } from "svelte";
	import type { AnnouncementLevelDto } from "@laccord/api/contract";
	import { ANNOUNCEMENT_TEXT_MAX, ANNOUNCEMENT_TITLE_MAX } from "@laccord/api/contract";
	import { LEVEL_ORDER, LEVELS, URGENT_CONFIRMATION_MESSAGE } from "$lib/announcements";
	import { announcementDefaultsText } from "$lib/creationDefaults";
	import type { AnnouncementFormValues } from "$lib/announcementForm";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import HelpButton from "./HelpButton.svelte";
	import Icon from "./Icon.svelte";
	import MoreOptions from "./MoreOptions.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Formulaire d'annonce (création en boîte ou en page, modification) : DEUX champs visibles (titre, message) ; niveau, projet,
	 * confirmation de lecture, publication différée et fin d'affichage sont sous « Plus d'options · <valeurs par défaut réelles> ».
	 * Même composant et même action serveur dans la boîte et dans la page de repli. Annonce URGENTE : étape de confirmation (R-1021) rendue
	 * par le serveur (`confirmUrgent`), utilisable au clavier et sans JavaScript ; son texte d'action grave est conservé.
	 */
	let {
		values,
		projects,
		canUrgent,
		readDefaults,
		submitAction,
		submitLabel,
		cancelHref,
		error = null,
		field = null,
		nonce = undefined,
		confirmUrgent = false,
		allowSchedule = true,
		publishedNote = null,
		autoReadDefault = true,
		revertAction = "?/revenir",
		submit,
		oncancel,
	}: {
		values: AnnouncementFormValues;
		projects: Array<{ id: string; name: string }>;
		canUrgent: boolean;
		readDefaults: Record<AnnouncementLevelDto, boolean>;
		submitAction: string;
		submitLabel: string;
		cancelHref: string;
		error?: string | null;
		/** Champ réellement fautif (le seul à porter `aria-invalid`). */
		field?: "titre" | "texte" | null;
		/** Change à chaque envoi : une même erreur répétée est ré-annoncée. */
		nonce?: unknown;
		confirmUrgent?: boolean;
		/** Faux pour une annonce déjà publiée : la date de publication n'est plus modifiable. */
		allowSchedule?: boolean;
		publishedNote?: string | null;
		/** Vrai en création : changer de niveau propose la confirmation de lecture par défaut de ce niveau. */
		autoReadDefault?: boolean;
		revertAction?: string;
		/** Traitement du résultat par la boîte ; absent = page (la saisie est conservée après une erreur). */
		submit?: SubmitFunction;
		oncancel?: () => void;
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	const guard = createSubmitGuard();

	let titre = $state(untrack(() => values.titre));
	let texte = $state(untrack(() => values.texte));
	let niveau = $state<AnnouncementLevelDto>(untrack(() => values.niveau));
	let projectId = $state(untrack(() => values.projectId));
	let publish = $state<"now" | "later">(untrack(() => values.publish));
	let publishAtLocal = $state(untrack(() => values.publishAtLocal));
	let endMode = $state<"date" | "none">(untrack(() => values.endMode));
	let endsAtLocal = $state(untrack(() => values.endsAtLocal));
	let readRequired = $state(untrack(() => values.readConfirmationRequired));
	let readTouched = $state(false);

	// Une page rechargée par le serveur (erreur sans JavaScript) rend de NOUVELLES valeurs : elles remplacent l'état local.
	let lastValues = untrack(() => values);
	$effect(() => {
		const v = values;
		if (v === lastValues) return;
		lastValues = v;
		untrack(() => {
			titre = v.titre;
			texte = v.texte;
			niveau = v.niveau;
			projectId = v.projectId;
			publish = v.publish;
			publishAtLocal = v.publishAtLocal;
			endMode = v.endMode;
			endsAtLocal = v.endsAtLocal;
			readRequired = v.readConfirmationRequired;
		});
	});

	const defaultsText = $derived(announcementDefaultsText({ niveau, endMode, endsAtLocal, readRequired, publish }));

	function chooseLevel(level: AnnouncementLevelDto) {
		niveau = level;
		if (autoReadDefault && !readTouched) readRequired = readDefaults[level];
	}

	let confirmHeading: HTMLElement | undefined = $state();
	let backButton: HTMLButtonElement | undefined = $state();
	let titleInput: HTMLInputElement | undefined = $state();
	let wasConfirming = false;

	$effect(() => {
		const confirming = confirmUrgent;
		if (confirming) {
			void tick().then(() => confirmHeading?.focus());
		} else if (wasConfirming) {
			void tick().then(() => titleInput?.focus());
		}
		wasConfirming = confirming;
	});

	// Par défaut, SvelteKit vide le formulaire après une réponse réussie : « Revenir au formulaire » doit conserver la saisie, et une erreur aussi.
	const keepInputs: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
		};
	};

	function onConfirmKeydown(event: KeyboardEvent) {
		if (event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			backButton?.click();
		}
	}

	const hasError = $derived(Boolean(error));
	const errorId = `annonce-error-${uid}`;
	// Un champ de « Plus d'options » fautif ouvre le repli (sinon le focus ne pourrait pas l'atteindre).
	const optionsOpen = $derived(hasError && field === null && !confirmUrgent);
</script>

<form method="post" action={submitAction} class="add-form" novalidate use:enhance={(input) => guard.wrap(submit ?? keepInputs)(input)}>
	<StatusMessage message={error} tone="error" {nonce} id={errorId} />

	{#if confirmUrgent}
		<!-- svelte-ignore a11y_no_noninteractive_element_interactions -- Échap : raccourci de retour, les boutons restent atteignables au clavier -->
		<section class="confirm" aria-labelledby="h-confirm-urgent-{uid}" onkeydown={onConfirmKeydown}>
			<h2 id="h-confirm-urgent-{uid}" tabindex="-1" bind:this={confirmHeading}>
				<Icon name="octagon-alert" size={22} /> Confirmer l'envoi d'une annonce urgente
			</h2>
			<p class="confirm-title">« <span data-ugc>{titre}</span> »</p>
			<p class="confirm-message">{URGENT_CONFIRMATION_MESSAGE}</p>
			<input type="hidden" name="titre" value={titre} />
			<input type="hidden" name="texte" value={texte} />
			<input type="hidden" name="niveau" value={niveau} />
			<input type="hidden" name="projectId" value={projectId} />
			<input type="hidden" name="publish" value={publish} />
			<input type="hidden" name="publishAtLocal" value={publishAtLocal} />
			<input type="hidden" name="endMode" value={endMode} />
			<input type="hidden" name="endsAtLocal" value={endsAtLocal} />
			{#if readRequired}<input type="hidden" name="readConfirmationRequired" value="on" />{/if}
			<input type="hidden" name="confirmeUrgent" value="1" />
			<div class="actions">
				<button type="submit" class="btn danger" aria-disabled={guard.pending ? "true" : undefined}>Envoyer l'annonce urgente à tous</button>
				<button type="submit" class="btn ghost" formaction={revertAction} bind:this={backButton}>Revenir au formulaire</button>
			</div>
			<p class="hint">Touche Échap : revenir au formulaire sans rien envoyer.</p>
		</section>
	{:else}
		<div class="field">
			<label class="lbl" for="titre-{uid}">Titre</label>
			<input
				id="titre-{uid}"
				name="titre"
				type="text"
				required
				maxlength={ANNOUNCEMENT_TITLE_MAX}
				bind:value={titre}
				bind:this={titleInput}
				autocomplete="off"
				enterkeyhint="next"
				aria-invalid={hasError && field === "titre" ? "true" : undefined}
				aria-describedby={hasError && field === "titre" ? errorId : undefined}
			/>
		</div>

		<div class="field">
			<label class="lbl" for="texte-{uid}">Message</label>
			<textarea
				id="texte-{uid}"
				name="texte"
				rows="5"
				required
				maxlength={ANNOUNCEMENT_TEXT_MAX}
				bind:value={texte}
				aria-invalid={hasError && field === "texte" ? "true" : undefined}
				aria-describedby={hasError && field === "texte" ? errorId : undefined}
			></textarea>
		</div>

		<MoreOptions summary={defaultsText} open={optionsOpen}>
			<fieldset>
				<legend class="lbl">Niveau</legend>
				{#each LEVEL_ORDER as level (level)}
					{#if level !== "URGENT" || canUrgent}
						<label class="choice">
							<input type="radio" name="niveau" value={level} checked={niveau === level} onchange={() => chooseLevel(level)} />
							<span class="choice-title"><Icon name={LEVELS[level].icon} size={18} /> {LEVELS[level].label}</span>
						</label>
					{/if}
				{/each}
			</fieldset>

			<div class="field">
				<label class="lbl" for="projectId-{uid}">Projet</label>
				<select id="projectId-{uid}" name="projectId" bind:value={projectId}>
					<option value="">Tout le groupe</option>
					{#each projects as project (project.id)}
						<option value={project.id}>{project.name}</option>
					{/each}
				</select>
			</div>

			<div class="check-line">
				<label class="choice">
					<input type="checkbox" name="readConfirmationRequired" bind:checked={readRequired} onchange={() => (readTouched = true)} />
					<span>Confirmation de lecture</span>
				</label>
				<HelpButton id="aide-lecture-{uid}" subject="la confirmation de lecture" text="Chaque membre devra cliquer « J'ai lu ». L'annonce reste à faire sur son accueil tant qu'il ne l'a pas fait." />
			</div>

			{#if allowSchedule}
				<fieldset>
					<legend class="lbl">Publication</legend>
					<label class="choice"><input type="radio" name="publish" value="now" bind:group={publish} /> <span>Maintenant</span></label>
					<label class="choice"><input type="radio" name="publish" value="later" bind:group={publish} /> <span>Plus tard</span></label>
					<div class="field">
						<label class="lbl" for="publishAtLocal-{uid}">Publier le</label>
						<input id="publishAtLocal-{uid}" name="publishAtLocal" type="datetime-local" bind:value={publishAtLocal} disabled={publish === "now"} />
					</div>
				</fieldset>
			{:else if publishedNote}
				<p class="hint">{publishedNote}</p>
			{/if}

			<fieldset>
				<legend class="lbl">Fin d'affichage</legend>
				<label class="choice"><input type="radio" name="endMode" value="date" bind:group={endMode} /> <span>À une date</span></label>
				<div class="field">
					<label class="lbl" for="endsAtLocal-{uid}">Fin le</label>
					<input id="endsAtLocal-{uid}" name="endsAtLocal" type="datetime-local" bind:value={endsAtLocal} disabled={endMode === "none"} />
				</div>
				<label class="choice"><input type="radio" name="endMode" value="none" bind:group={endMode} /> <span>Sans date de fin</span></label>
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
	{/if}
</form>

<style>
	.choice-title {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1);
		font-weight: 600;
	}

	.confirm {
		border: 3px solid var(--color-danger);
		border-radius: var(--radius-card);
		background: var(--color-danger-bg);
		color: var(--color-danger-ink);
		padding: var(--space-4);
	}

	.confirm h2 {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0 0 var(--space-2);
		font-size: 1.2rem;
		color: var(--color-danger-ink);
	}

	.confirm-title {
		font-weight: 700;
		overflow-wrap: break-word;
		margin: var(--space-1) 0;
	}

	.confirm-message {
		margin: var(--space-1) 0 var(--space-3);
	}

	.confirm :global(.hint) {
		color: var(--color-danger-ink);
		margin-top: var(--space-2);
	}

	.btn.danger,
	.btn.danger:hover {
		background: var(--color-danger);
		border-color: var(--color-danger);
		color: var(--color-on-danger);
	}
</style>
