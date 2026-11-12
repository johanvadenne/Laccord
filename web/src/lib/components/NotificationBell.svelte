<script lang="ts">
	import { onMount } from "svelte";
	import { announcedUnreadCount, ensureNotificationsStream, setUnreadCount, unreadCount } from "$lib/notificationsStream";
	import Icon from "./Icon.svelte";
	import VisuallyHidden from "./VisuallyHidden.svelte";

	/** Compteur calculé par le serveur pour cette page (valeur initiale et valeur de repli sans JavaScript). */
	let { initialCount }: { initialCount: number } = $props();

	// `unreadCount`/`announcedUnreadCount` sont des stores module-level : ne
	// jamais les lire pendant le rendu serveur (un process Node dessert
	// plusieurs utilisateurs, ce serait une fuite d'un compteur vers un
	// autre). Ils restent donc `null` tant que le composant n'est pas monté
	// côté client ; avant cela, l'affichage retombe sur `initialCount`.
	let liveCount: number | null = $state(null);
	// Valeur à annoncer dans la région `role="status"` — débouncée côté store
	// (voir $lib/notificationsStream.ts) pour qu'une rafale d'événements SSE
	// ne produise jamais plusieurs interruptions vocales successives. Le
	// compteur *visuel* n'est, lui, jamais débouncé.
	let liveAnnounced: number | null = $state(null);

	onMount(() => {
		ensureNotificationsStream(initialCount);
		const stopCount = unreadCount.subscribe((value) => (liveCount = value));
		const stopAnnounced = announcedUnreadCount.subscribe((value) => (liveAnnounced = value));
		return () => {
			stopCount();
			stopAnnounced();
		};
	});

	// Une navigation ou une action qui recharge la page apporte un compteur
	// serveur plus récent (ex. « Tout lire ») : on aligne les stores dessus.
	let lastSeen: number | undefined;
	$effect(() => {
		const value = initialCount;
		if (lastSeen !== undefined && value !== lastSeen) setUnreadCount(value);
		lastSeen = value;
	});

	const shown = $derived(liveCount ?? initialCount);
	const announced = $derived(liveAnnounced ?? initialCount);
	const label = $derived(shown === 0 ? "Notifications" : `Notifications, ${shown} non lue${shown === 1 ? "" : "s"}`);
	const announcement = $derived(
		announced > 0 ? `${announced} notification${announced === 1 ? "" : "s"} non lue${announced === 1 ? "" : "s"}` : "",
	);
</script>

<a class="bell" href="/notifications" aria-label={label}>
	<Icon name="bell" size={22} />
	{#if shown > 0}
		<span class="count" aria-hidden="true">{shown > 99 ? "99+" : shown}</span>
	{/if}
</a>
<!-- Annonce discrète (RGAA) : région de statut distincte du lien, jamais de déplacement du focus. -->
<span role="status" aria-live="polite" class="live"><VisuallyHidden>{announcement}</VisuallyHidden></span>

<style>
	.bell {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 44px;
		min-height: 44px;
		color: var(--color-ink-soft);
		border-radius: var(--radius-pill);
		text-decoration: none;
	}

	.bell:hover {
		background: var(--color-sunken);
	}

	.count {
		position: absolute;
		top: 2px;
		right: 0;
		min-width: 1.2rem;
		height: 1.2rem;
		padding: 0 0.3rem;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 999px;
		background: var(--color-news);
		color: var(--color-bubble-ink);
		box-shadow: 0 0 0 2px var(--color-bubble-edge);
		font-size: var(--text-min);
		font-weight: 800;
		line-height: 1;
	}

	.live {
		display: inline-block;
	}
</style>
