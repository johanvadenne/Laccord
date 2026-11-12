<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { tick } from "svelte";
	import type { InviteLink } from "$lib/dialogPayload";

	/**
	 * Un lien d'invitation ACTIF : champ en lecture seule, « Copier » et « Partager » (avec JavaScript seulement : rien d'inerte sans lui),
	 * « Désactiver ce lien » avec confirmation légère. Une ligne par lien actif : aucun lien valable n'est jamais invisible.
	 * Le focus ne se perd pas quand un bouton disparaît : il passe au bouton de confirmation, puis revient sur « Désactiver ce lien ».
	 */
	let {
		link,
		label,
		hydrated,
		canShare,
		pending,
		revoke,
		revokeAction,
		describedBy,
		onsay,
	}: {
		link: InviteLink;
		label: string;
		hydrated: boolean;
		canShare: boolean;
		/** Un envoi est en cours dans le formulaire d'invitation : les boutons sont désactivés (aria-disabled). */
		pending: boolean;
		revoke: SubmitFunction;
		revokeAction: string;
		describedBy: string;
		/** Annonce une phrase dans la région de statut du formulaire (ré-annoncée même si le texte est identique). */
		onsay: (text: string) => void;
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	let confirming = $state(false);
	let input: HTMLInputElement | undefined = $state();
	let askButton: HTMLButtonElement | undefined = $state();
	let confirmButton: HTMLButtonElement | undefined = $state();

	async function copy() {
		try {
			await navigator.clipboard.writeText(link.url);
			onsay("Lien copié.");
		} catch {
			input?.focus();
			input?.select();
			onsay("Copie impossible ici : le lien est sélectionné, copiez-le avec Ctrl+C.");
		}
	}

	async function share() {
		try {
			await navigator.share({ title: "Invitation Laccord", url: link.url });
		} catch {
			// Partage annulé : rien à signaler.
		}
	}

	async function ask() {
		confirming = true;
		await tick();
		confirmButton?.focus();
	}

	async function keep() {
		confirming = false;
		await tick();
		askButton?.focus();
	}
</script>

<div class="link" data-invite-link>
	<div class="field">
		<label class="lbl" for="invite-url-{uid}">{label}</label>
		<input
			bind:this={input}
			id="invite-url-{uid}"
			data-invite-input
			type="text"
			readonly
			value={link.url}
			aria-describedby={describedBy}
			onfocus={(event) => event.currentTarget.select()}
		/>
	</div>
	{#if hydrated}
		<div class="actions">
			<button type="button" class="btn" aria-label="Copier le lien d'invitation{label === `Lien d'invitation` ? '' : ` (${label})`}" onclick={copy}>Copier</button>
			{#if canShare}<button type="button" class="btn secondary" aria-label="Partager le lien d'invitation{label === `Lien d'invitation` ? '' : ` (${label})`}" onclick={share}>Partager</button>{/if}
		</div>
	{/if}
	<form method="post" action={revokeAction} use:enhance={revoke} class="inline">
		<input type="hidden" name="invitationId" value={link.id} />
		{#if hydrated && !confirming}
			<button bind:this={askButton} type="button" class="btn ghost small" aria-label="Désactiver ce lien{label === `Lien d'invitation` ? '' : ` (${label})`}" onclick={ask}>Désactiver ce lien</button>
		{:else if hydrated}
			<span class="confirm" role="group" aria-label="Confirmer la désactivation du lien">
				<span class="hint">Ce lien ne fonctionnera plus.</span>
				<button bind:this={confirmButton} type="submit" class="btn small" aria-disabled={pending ? "true" : undefined}>Désactiver</button>
				<button type="button" class="btn secondary small" onclick={keep}>Garder le lien</button>
			</span>
		{:else}
			<button type="submit" class="btn ghost small" aria-label="Désactiver ce lien{label === `Lien d'invitation` ? '' : ` (${label})`}">Désactiver ce lien</button>
		{/if}
	</form>
</div>

<style>
	.link {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}

	:global(.link + .link) {
		border-top: 1px solid var(--color-border);
		padding-top: var(--space-3);
	}

	.inline {
		margin: 0;
	}

	.confirm {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	input[readonly] {
		text-overflow: ellipsis;
	}
</style>
