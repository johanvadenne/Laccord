<script lang="ts">
	import { enhance } from "$app/forms";
	import { keepFocus } from "$lib/keepFocus";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const user = $derived(data.user);
	const requestError = $derived(form && "error" in form && form.scope === "request" ? form.error : null);
	const confirmError = $derived(form && "error" in form && form.scope === "confirm" ? form.error : null);
	const codeSent = $derived(form !== null && form !== undefined && "codeSent" in form && form.codeSent === true);
	const changed = $derived(form && "emailChanged" in form ? form.emailChanged : null);
</script>

<svelte:head>
	<title>Paramètres, connexion — Laccord</title>
</svelte:head>

<h1>Connexion</h1>

<section aria-labelledby="h-compte">
	<h2 id="h-compte">Mon compte</h2>
	<dl class="facts">
		<div><dt>Adresse e-mail</dt><dd>{changed ?? user?.email}</dd></div>
		<div><dt>Méthode de connexion</dt><dd>Adresse e-mail et code à usage unique (envoyé à chaque connexion)</dd></div>
	</dl>
	<p class="hint">La connexion avec Google, Apple ou d'autres services n'est pas encore disponible.</p>
</section>

<section aria-labelledby="h-changer">
	<h2 id="h-changer">Changer d'adresse e-mail</h2>
	{#if changed}
		<p class="confirmation" role="status">
			Votre adresse est maintenant {changed}. Cet appareil reste connecté ; vos autres appareils ont été déconnectés par sécurité, et un message d'information a été envoyé à l'ancienne adresse.
		</p>
	{:else}
		<p class="hint">
			Saisissez la nouvelle adresse : un code de confirmation lui est envoyé (valable 15 minutes). L'adresse ne change qu'après sa confirmation ; vos autres appareils seront alors déconnectés par sécurité.
		</p>
		<form method="post" action="?/request" use:enhance={keepFocus} class="stack">
			<label for="nouvelle-adresse">Nouvelle adresse e-mail <span class="req">(obligatoire)</span></label>
			<input
				id="nouvelle-adresse"
				name="newEmail"
				type="email"
				required
				autocomplete="email"
				maxlength="254"
				value={form && "newEmail" in form ? form.newEmail : ""}
				aria-invalid={requestError ? "true" : undefined}
				aria-describedby={requestError ? "nouvelle-adresse-erreur" : undefined}
			/>
			{#if requestError}
				<p id="nouvelle-adresse-erreur" class="field-error" role="alert">{requestError}</p>
			{/if}
			<button type="submit">Envoyer le code</button>
		</form>

		{#if codeSent}
			<p class="confirmation" role="status" data-focus-fallback tabindex="-1">
				{form && "message" in form ? form.message : "Un code de confirmation a été envoyé."}
			</p>
			<form method="post" action="?/confirm" use:enhance={keepFocus} class="stack">
				<label for="code-confirmation">Code reçu à la nouvelle adresse <span class="req">(obligatoire)</span></label>
				<input
					id="code-confirmation"
					name="code"
					type="text"
					inputmode="numeric"
					autocomplete="one-time-code"
					pattern={"[0-9]{6}"}
					maxlength="6"
					required
					aria-invalid={confirmError ? "true" : undefined}
					aria-describedby={confirmError ? "code-erreur" : undefined}
				/>
				{#if confirmError}
					<p id="code-erreur" class="field-error" role="alert">{confirmError}</p>
				{/if}
				<button type="submit">Confirmer la nouvelle adresse</button>
			</form>
		{/if}
	{/if}
</section>

<style>
	section {
		margin-top: 1.75rem;
	}
	.facts {
		display: grid;
		gap: 0.6rem;
		margin: 0;
	}
	.facts dt {
		font-weight: 700;
	}
	.facts dd {
		margin: 0;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		max-width: 28em;
		margin: 0.5rem 0 1rem;
	}
	input {
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--color-muted-border);
		border-radius: 6px;
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
	}
	.hint {
		color: var(--color-ink-soft);
		max-width: 40em;
	}
	.req {
		font-weight: 400;
		color: var(--color-ink-soft);
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
		margin: 0.2rem 0;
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
		padding: 0.4rem 1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}
</style>
