<script lang="ts">
	import Dialog from "../../../src/lib/components/Dialog.svelte";

	let {
		withField = true,
		onclose,
		busy = false,
		status = "",
		startOpen = false,
	}: { withField?: boolean; onclose?: () => void; busy?: boolean; status?: string; startOpen?: boolean } = $props();
	// svelte-ignore state_referenced_locally -- valeur initiale seulement (boîte demandée ouverte dès le montage)
	let open = $state(startOpen);
	let trigger: HTMLButtonElement | undefined = $state();
</script>

<button bind:this={trigger} type="button" onclick={() => (open = true)}>Ajouter</button>
<a href="/hors-boite">Lien hors de la boîte</a>

<Dialog bind:open title="Que voulez-vous ajouter ?" {trigger} {onclose} {busy} {status}>
	{#if withField}
		<form onsubmit={(event) => event.preventDefault()}>
			<label for="nom">Nom du groupe</label>
			<input id="nom" name="nom" />
			<button type="submit">Créer le groupe</button>
			<a href="/ailleurs">Annuler</a>
		</form>
	{:else}
		<p>Aucun champ ici.</p>
	{/if}
</Dialog>
