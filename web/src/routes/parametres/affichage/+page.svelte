<script lang="ts">
	import { enhance } from "$app/forms";
	import IndicatorBubble from "$lib/components/IndicatorBubble.svelte";
	import { PALETTE_LABELS, PALETTE_VALUES, THEME_LABELS, THEME_VALUES } from "$lib/display";
	import { keepFocus } from "$lib/keepFocus";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const prefs = $derived(data.preferences);
	const error = $derived(form && "error" in form ? form.error : null);

	const PALETTE_HELP: Record<string, string> = {
		DEFAUT: "Les couleurs d'origine de Laccord.",
		PROTANOPIE: "Adaptée à la difficulté à percevoir le rouge.",
		DEUTERANOPIE: "Adaptée à la difficulté à percevoir le vert.",
		TRITANOPIE: "Adaptée à la difficulté à distinguer le bleu et le jaune.",
		CONTRASTE_ELEVE: "Texte noir ou blanc pur, bordures marquées.",
	};
</script>

<svelte:head>
	<title>Paramètres, affichage — Laccord</title>
</svelte:head>

<h1>Affichage</h1>

{#if error}
	<p class="field-error" role="alert">{error}</p>
{/if}
{#if form && "saved" in form}
	<p class="confirmation" role="status" data-focus-fallback tabindex="-1">Vos réglages d'affichage sont enregistrés.</p>
	{#if form.bullesActions === false}
		<p class="notice" role="status">Vous risquez de manquer des votes : les bulles d'actions attendues ne s'affichent plus sur votre accueil.</p>
	{/if}
{/if}

<form method="post" action="?/save" use:enhance={keepFocus}>
	<fieldset>
		<legend>Thème</legend>
		{#each THEME_VALUES as value (value)}
			<label class="choice">
				<input type="radio" name="theme" {value} checked={prefs.theme === value} />
				<span>{THEME_LABELS[value]}</span>
			</label>
		{/each}
		<p class="hint">« Automatique » suit le réglage clair ou sombre de votre appareil, et son réglage de contraste.</p>
	</fieldset>

	<fieldset>
		<legend>Palette de couleurs</legend>
		{#each PALETTE_VALUES as value (value)}
			<label class="choice">
				<input type="radio" name="palette" {value} checked={prefs.palette === value} aria-describedby={`aide-${value}`} />
				<span>
					<strong>{PALETTE_LABELS[value]}</strong>
					<span id={`aide-${value}`} class="hint inline">{PALETTE_HELP[value]}</span>
				</span>
			</label>
		{/each}
		<div class="preview">
			<p class="hint">Aperçu des bulles (le texte et la forme les distinguent, jamais la couleur seule) :</p>
			<span class="preview-row">
				<IndicatorBubble indicateur={{ type: "ACTION", compte: 2, affichage: "2", texte: "2 actions attendues" }} always />
				<IndicatorBubble indicateur={{ type: "NOUVEAUTE", compte: 5, affichage: "5", texte: "5 nouveautés" }} always />
			</span>
		</div>
		<p class="hint">Une palette personnalisée n'est pas encore disponible.</p>
	</fieldset>

	<fieldset>
		<legend>Bulles sur l'accueil</legend>
		<label class="choice">
			<input type="checkbox" name="bullesNouveautes" checked={prefs.bullesNouveautes} />
			<span>Afficher les bulles de nouveautés</span>
		</label>
		<label class="choice">
			<input type="checkbox" name="bullesActions" checked={prefs.bullesActions} aria-describedby="avert-actions" />
			<span>Afficher les bulles d'actions attendues</span>
		</label>
		<p id="avert-actions" class="notice">Si vous les désactivez : vous risquez de manquer des votes. Les actions restent listées dans chaque groupe.</p>
	</fieldset>

	<button type="submit">Enregistrer mes réglages</button>
</form>

<section aria-labelledby="h-texte">
	<h2 id="h-texte">Taille du texte</h2>
	<p>La taille du texte suit le réglage de votre navigateur ou de votre téléphone.</p>
	<details>
		<summary>Comment agrandir le texte ?</summary>
		<ul>
			<li>Ordinateur : touches Ctrl et + (Cmd et + sur Mac) pour agrandir, Ctrl et 0 pour revenir à la taille normale.</li>
			<li>Téléphone Android : Paramètres, Affichage, Taille de la police.</li>
			<li>iPhone : Réglages, Accessibilité, Affichage et taille du texte.</li>
		</ul>
	</details>
</section>

<style>
	form {
		display: flex;
		flex-direction: column;
		gap: 1.25rem;
		max-width: 36em;
	}
	fieldset {
		border: 1px solid var(--color-border);
		border-radius: 8px;
		padding: 0.75rem 1rem;
		background: var(--color-surface);
	}
	legend {
		font-weight: 700;
		padding: 0 0.4rem;
	}
	.choice {
		display: flex;
		align-items: flex-start;
		gap: 0.6rem;
		min-height: 44px;
		padding: 0.4rem 0;
		cursor: pointer;
	}
	.choice > span {
		min-width: 0;
		overflow-wrap: break-word;
	}
	.choice input {
		margin-top: 0.1rem;
		flex-shrink: 0;
	}
	.hint {
		color: var(--color-ink-soft);
		margin: 0.2rem 0;
	}
	.hint.inline {
		display: block;
		font-size: 0.92rem;
	}
	.preview {
		margin-top: 0.5rem;
	}
	.preview-row {
		display: inline-flex;
		gap: 0.75rem;
		align-items: center;
		padding: 0.25rem;
	}
	.notice {
		border-left: 4px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		padding: 0.5rem 0.8rem;
		margin: 0.4rem 0 0;
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
	}
	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.4rem 0.7rem;
		max-width: 36em;
	}
	button {
		align-self: flex-start;
		min-height: 44px;
		padding: 0.4rem 1.1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}
	section {
		margin-top: 2rem;
	}
	summary {
		min-height: 44px;
		display: flex;
		align-items: center;
		cursor: pointer;
		font-weight: 600;
	}
</style>
