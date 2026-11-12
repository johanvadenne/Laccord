<script lang="ts">
	import { page } from "$app/state";

	// Le jeton est dans l'adresse de la page ; il est ré-encodé pour les liens (jamais affiché).
	const token = $derived(encodeURIComponent(page.params.token ?? ""));
</script>

<svelte:head>
	<title>Télécharger mes données — Laccord</title>
	<meta name="robots" content="noindex, nofollow" />
</svelte:head>

<h1>Vos données Laccord</h1>
<p>Votre copie est prête. Le lien est personnel, valable 7 jours et limité à quelques téléchargements : ne le partagez pas.</p>

<ul class="files">
	<li>
		<a class="button-link" href={`/donnees/telechargement/${token}/donnees`} download>Télécharger mes données (fichier JSON)</a>
	</li>
	<li>
		<a class="button-link secondary" href={`/donnees/telechargement/${token}/lisez-moi`} download>Lire le lisez-moi (fichier texte)</a>
	</li>
</ul>
<p class="hint">
	Les votes secrets ne figurent pas dans cette copie, ni aucune donnée d'une autre personne. Si ce lien ne fonctionne plus, demandez une nouvelle
	copie depuis Paramètres, Mes données.
</p>

<style>
	.files {
		list-style: none;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		align-items: flex-start;
	}
	.button-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0.4rem 1.1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border-radius: 6px;
		font-weight: 600;
		text-decoration: none;
	}
	.button-link.secondary {
		background: var(--color-surface);
		color: var(--color-ink);
		border: 1px solid var(--color-muted-border);
	}
	.hint {
		color: var(--color-ink-soft);
		max-width: 40em;
	}
</style>
