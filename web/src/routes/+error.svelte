<script lang="ts">
	import "../app.css";
	import { page } from "$app/state";
	import { usesPublicChrome } from "$lib/publicRoutes";

	// Panne de l'API : le `load` racine a échoué, la mise en page n'existe pas (aucune donnée de layout) ;
	// on fournit alors nous-mêmes le repère `main`. Sinon la mise en page (en-tête, fil d'Ariane) entoure déjà la page.
	const bare = $derived(!("apiDown" in page.data));
	const unavailable = $derived(page.status === 503 || page.error?.unavailable === true);
	// Pages des personnes sans compte (tranche 12) : page d'erreur NEUTRE, la même pour un lien inconnu, expiré, désactivé ou remplacé.
	const neutral = $derived(page.error?.neutral === true);
	const tooMany = $derived(page.status === 429 && (page.error?.retryAfter !== undefined || usesPublicChrome(page.route?.id)));
	const publicPage = $derived(neutral || tooMany || usesPublicChrome(page.route?.id));
	const title = $derived(
		neutral
			? "Ce lien n'est pas disponible"
			: tooMany
				? "Un instant, s'il vous plaît"
				: unavailable
			? "Le service est momentanément indisponible"
			: page.status === 404
				? "Page introuvable"
				: page.status === 403
					? "Accès refusé"
					: "Un problème est survenu",
	);

	function retry() {
		location.reload();
	}
</script>

<svelte:head>
	<title>{title} — Laccord</title>
</svelte:head>

{#snippet content()}
	<h1 tabindex="-1">{title}</h1>

	{#if neutral}
		<p role="alert">{page.error?.message}</p>
		<p>Si vous pensez qu'il s'agit d'une erreur, demandez un nouveau lien à la personne qui vous l'a transmis.</p>
	{:else if tooMany}
		<p role="alert">
			{page.error?.message ?? "Trop de demandes en peu de temps."}
			{#if page.error?.retryAfter}Réessayez dans {page.error.retryAfter} seconde{page.error.retryAfter > 1 ? "s" : ""}.{/if}
		</p>
	{:else if unavailable}
		<p role="alert">
			Laccord n'arrive pas à joindre ses serveurs pour le moment. Vos données ne sont pas perdues : patientez
			quelques instants puis réessayez.
		</p>
		<p><button type="button" class="retry" onclick={retry}>Réessayer</button></p>
	{:else if page.status === 404}
		<p>{page.error?.message ?? "Cette page n'existe pas, ou l'adresse est incomplète."}</p>
	{:else if page.status === 403}
		<p>{page.error?.message ?? "Vous n'avez pas accès à cette page."}</p>
		{#if page.error?.sanctionsHref}
			<p><a class="standalone-link" href={page.error.sanctionsHref}>Voir mes sanctions</a></p>
		{/if}
	{:else}
		<p>
			Quelque chose ne s'est pas déroulé comme prévu ({page.status}). Vous pouvez réessayer, ou revenir à
			l'accueil.
		</p>
	{/if}

	{#if !publicPage}
		<p><a class="standalone-link" href="/groupes">Revenir à mes groupes</a></p>
	{/if}
{/snippet}

{#if bare}
	<main id="contenu" class="bare">
		{@render content()}
	</main>
{:else}
	{@render content()}
{/if}

<style>
	.bare {
		max-width: 720px;
		margin: 0 auto;
		padding: 2rem 1.25rem 4rem;
	}

	.retry {
		min-height: 44px;
		padding: 0 1.25rem;
		border: 1px solid var(--color-accent-dark);
		background: var(--color-accent-dark);
		color: var(--color-accent-contrast);
		border-radius: 10px;
		font-weight: 600;
		cursor: pointer;
	}

	h1:focus {
		outline: none;
	}
</style>
