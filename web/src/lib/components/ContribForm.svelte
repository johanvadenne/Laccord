<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { remainingNotice, type ContribFormState } from "$lib/contribForm";
	import type { ContribKind } from "$lib/contribOptions";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import MoreOptions from "./MoreOptions.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Formulaire d'ajout d'un sujet (raison pour / contre, question, problème, choix, tâche, responsable) : UN composant pour la boîte et pour la
	 * page de repli, qui postent vers la même action serveur. Un champ visible par défaut (le choix en a trois, la raison en Mixte deux), le
	 * reste est replié. Étiquette visible au-dessus, champs de 48 px, erreur de 20 mots au plus, saisie conservée.
	 */
	let {
		kind,
		form = null,
		action,
		submit,
		cancelHref,
		oncancel,
		anonymatMode = "NOMINATIF",
		members = [],
		backHref,
		onback,
	}: {
		kind: ContribKind;
		form?: ContribFormState | null;
		action: string;
		submit?: SubmitFunction;
		cancelHref: string;
		oncancel?: () => void;
		anonymatMode?: "NOMINATIF" | "MIXTE" | "ANONYME";
		members?: Array<{ userId: string; name: string }>;
		/** « Retour à la liste » (absent quand le type est le seul choix possible). */
		backHref?: string;
		onback?: () => void;
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	const guard = createSubmitGuard();
	const errorId = $derived(form?.error ? `contrib-error-${uid}` : "");
	const fieldKey = $derived(form?.error ? (form.field ?? null) : null);
	const v = (name: string) => form?.values?.[name] ?? "";
	const invalid = (name: string) => (fieldKey === name ? "true" : undefined);
	const describedBy = (name: string) => (fieldKey === name ? errorId : undefined);

	let raison = $state("");
	let seeded: ContribFormState | null | undefined = undefined;
	// La saisie conservée après un échec reprend la main sur le compteur, une seule fois par réponse.
	$effect(() => {
		const current = form;
		if (current !== seeded) {
			seeded = current;
			if (current?.values?.text !== undefined) raison = current.values.text;
		}
	});
	const notice = $derived(remainingNotice(raison.length, 200));
	const detailOpen = $derived(v("detail") !== "");
	const moreOpen = $derived(v("description") !== "" || v("type") === "LIEU" || v("type") === "BENEVOLES" || v("chercheDeLAide") === "on");
	const extraOptions = $derived(v("option3") !== "" || v("option4") !== "" || fieldKey === "option3" || fieldKey === "option4");
	const camp = $derived(kind === "contre" ? "contre" : "pour");
	const button = $derived(kind === "tache" ? "Créer la tâche" : kind === "responsable" ? "Désigner" : "Publier");
</script>

<form method="post" {action} class="add-form" novalidate use:enhance={(input) => guard.wrap(submit)(input)}>
	<StatusMessage message={form?.error} tone="error" nonce={form} id={errorId || undefined} />

	{#if kind === "pour" || kind === "contre"}
		<div class="field">
			<label class="lbl" for="text-{uid}">Votre raison {camp}</label>
			<input
				id="text-{uid}"
				name="text"
				type="text"
				autocomplete="off"
				enterkeyhint="send"
				bind:value={raison}
				aria-invalid={invalid("text")}
				aria-describedby={describedBy("text")}
			/>
			<p class="count" aria-hidden="true">{raison.length} / 200</p>
			<p class="sr-only" aria-live="polite">{notice}</p>
		</div>
		<details class="more" open={detailOpen}>
			<summary>Ajouter un détail (facultatif)</summary>
			<div class="field">
				<label class="lbl" for="detail-{uid}">Le détail</label>
				<textarea id="detail-{uid}" name="detail" rows="3" autocomplete="off">{v("detail")}</textarea>
			</div>
		</details>
		{#if anonymatMode === "MIXTE"}
			<label class="check" for="anonyme-{uid}">
				<input id="anonyme-{uid}" name="estAnonyme" type="checkbox" checked={v("estAnonyme") === "on"} />
				<span>Publier sans mon nom</span>
			</label>
		{:else if anonymatMode === "ANONYME"}
			<p class="hint">Ce sujet est anonyme : votre raison sera publiée sous « Membre N ».</p>
		{/if}
	{:else if kind === "question" || kind === "probleme"}
		<div class="field">
			<label class="lbl" for="title-{uid}">{kind === "question" ? "Votre question" : "Le problème"}</label>
			<input
				id="title-{uid}"
				name="title"
				type="text"
				autocomplete="off"
				enterkeyhint="send"
				value={v("title")}
				aria-invalid={invalid("title")}
				aria-describedby={describedBy("title")}
			/>
		</div>
		<details class="more" open={detailOpen}>
			<summary>Ajouter un détail (facultatif)</summary>
			<div class="field">
				<label class="lbl" for="detail-{uid}">Le détail</label>
				<textarea id="detail-{uid}" name="detail" rows="3" autocomplete="off">{v("detail")}</textarea>
			</div>
		</details>
	{:else if kind === "choix"}
		<div class="field">
			<label class="lbl" for="title-{uid}">Le choix à faire</label>
			<input id="title-{uid}" name="title" type="text" autocomplete="off" value={v("title")} aria-invalid={invalid("title")} aria-describedby={describedBy("title")} />
		</div>
		<div class="field">
			<label class="lbl" for="option1-{uid}">Première option</label>
			<input id="option1-{uid}" name="option1" type="text" autocomplete="off" value={v("option1")} aria-invalid={invalid("option1")} aria-describedby={describedBy("option1")} />
		</div>
		<div class="field">
			<label class="lbl" for="option2-{uid}">Deuxième option</label>
			<input id="option2-{uid}" name="option2" type="text" autocomplete="off" enterkeyhint="send" value={v("option2")} aria-invalid={invalid("option2")} aria-describedby={describedBy("option2")} />
		</div>
		<details class="more" open={extraOptions}>
			<summary>Ajouter une option</summary>
			<div class="field">
				<label class="lbl" for="option3-{uid}">Troisième option</label>
				<input id="option3-{uid}" name="option3" type="text" autocomplete="off" value={v("option3")} aria-invalid={invalid("option3")} aria-describedby={describedBy("option3")} />
			</div>
			<div class="field">
				<label class="lbl" for="option4-{uid}">Quatrième option</label>
				<input id="option4-{uid}" name="option4" type="text" autocomplete="off" value={v("option4")} aria-invalid={invalid("option4")} aria-describedby={describedBy("option4")} />
			</div>
		</details>
	{:else if kind === "tache"}
		<div class="field">
			<label class="lbl" for="titre-{uid}">Titre de la tâche</label>
			<input id="titre-{uid}" name="titre" type="text" autocomplete="off" enterkeyhint="send" value={v("titre")} aria-invalid={invalid("titre")} aria-describedby={describedBy("titre")} />
		</div>
		<MoreOptions summary="Type : simple, sans description" open={moreOpen}>
			<div class="field">
				<label class="lbl" for="type-{uid}">Type de tâche</label>
				<select id="type-{uid}" name="type">
					<option value="SIMPLE" selected={v("type") === "SIMPLE" || v("type") === ""}>Simple</option>
					<option value="LIEU" selected={v("type") === "LIEU"}>Lieu</option>
					<option value="BENEVOLES" selected={v("type") === "BENEVOLES"}>Bénévoles</option>
				</select>
			</div>
			<div class="field">
				<label class="lbl" for="description-{uid}">Description</label>
				<textarea id="description-{uid}" name="description" rows="3" autocomplete="off">{v("description")}</textarea>
			</div>
			<label class="check" for="aide-{uid}">
				<input id="aide-{uid}" name="chercheDeLAide" type="checkbox" checked={v("chercheDeLAide") === "on"} />
				<span>Cette tâche cherche de l'aide</span>
			</label>
		</MoreOptions>
	{:else}
		<div class="field">
			<label class="lbl" for="user-{uid}">Membre</label>
			<select id="user-{uid}" name="userId" aria-invalid={invalid("userId")} aria-describedby={describedBy("userId")}>
				<option value="">Choisir un membre</option>
				{#each members as member (member.userId)}
					<option value={member.userId} selected={v("userId") === member.userId}>{member.name}</option>
				{/each}
			</select>
		</div>
	{/if}

	<div class="actions">
		<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>{button}</button>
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
	{#if backHref}
		<p class="back">
			<a
				class="standalone-link"
				href={backHref}
				onclick={(event) => {
					if (onback) {
						event.preventDefault();
						onback();
					}
				}}>Retour à la liste</a
			>
		</p>
	{/if}
</form>

<style>
	.count {
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
		text-align: right;
	}

	.check {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 44px;
		font-weight: 600;
	}

	.back {
		margin: 0;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
