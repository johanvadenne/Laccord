<script lang="ts">
	import { tick, untrack } from "svelte";
	import Icon from "./Icon.svelte";

	/**
	 * Message d'état (design-system.md §3) : icône + texte (20 mots au plus), jamais la couleur seule.
	 * `success` et `info` : région `role="status"` ; `error` et `warning` : `role="alert"`. Le conteneur existe toujours (même vide), car une
	 * région ajoutée en même temps que son texte n'est pas annoncée ; il n'est visible que s'il y a un message.
	 * `focusable` : le message prend le focus quand il apparaît (erreur d'un formulaire).
	 * `nonce` : change à CHAQUE envoi (l'objet `form` renvoyé par l'action). Une même erreur répétée (même texte) est alors retirée puis
	 * remise pour être ré-annoncée par les lecteurs d'écran, et reprend le focus.
	 */
	let {
		message,
		tone = "info",
		focusable = false,
		id,
		nonce,
	}: { message: string | null | undefined; tone?: "info" | "success" | "warning" | "error"; focusable?: boolean; id?: string; nonce?: unknown } = $props();

	const role = $derived(tone === "error" || tone === "warning" ? "alert" : "status");
	const icon = $derived(tone === "success" ? "circle-check" : tone === "info" ? "info" : "alert");
	let box: HTMLElement | undefined = $state();
	let blink = $state(false);
	let lastMessage = "";
	let lastNonce: unknown = undefined;
	$effect(() => {
		const text = message;
		const token = nonce;
		untrack(() => {
			if (!text) {
				lastMessage = "";
				return;
			}
			const repeated = text === lastMessage && token !== lastNonce;
			lastMessage = text;
			lastNonce = token;
			if (!repeated) {
				if (focusable) box?.focus();
				return;
			}
			// Même texte qu'avant : on le retire puis on le remet pour que la région vive le soit de nouveau.
			blink = true;
			void tick()
				.then(() => {
					blink = false;
					return tick();
				})
				.then(() => {
					if (focusable) box?.focus();
				});
		});
	});
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -- tabindex=-1 : cible de focus programmatique (jamais dans l'ordre de tabulation) -->
<div bind:this={box} {id} class="msg {tone}" class:empty={!message || blink} {role} tabindex={focusable && message ? -1 : undefined} data-focus-fallback={focusable ? "" : undefined}>
	{#if message && !blink}
		<Icon name={icon} size={20} />
		<span>{message}</span>
	{/if}
</div>

<style>
	.msg {
		display: flex;
		align-items: flex-start;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-button);
		font-weight: 600;
		background: var(--color-info-bg);
		color: var(--color-ink);
	}

	.msg :global(svg) {
		margin-top: 0.1rem;
		flex: none;
	}

	/* Région vide mais présente dans l'arbre d'accessibilité : l'apparition du texte est annoncée (display: none ne le serait pas). */
	.empty {
		height: 0;
		padding: 0;
		overflow: hidden;
		box-shadow: none;
		background: transparent;
	}

	.success {
		background: var(--color-ok-bg);
		color: var(--color-ok-ink);
	}

	.warning {
		background: var(--color-warning-bg);
		color: var(--color-warn-ink);
		box-shadow: inset 0 0 0 1px var(--color-warning-border);
	}

	.error {
		background: var(--color-error-bg);
		color: var(--color-error);
		box-shadow: inset 0 0 0 1px var(--color-error);
	}

	.msg:focus {
		outline: var(--focus-ring);
		outline-offset: 2px;
	}
</style>
