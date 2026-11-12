<script lang="ts">
	import InvitationsSection from "$lib/components/InvitationsSection.svelte";
	import PublicLinksSection from "$lib/components/PublicLinksSection.svelte";
	import { RESPONSE_LABELS } from "$lib/events";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const scope = $derived(form && "scope" in form ? form.scope : null);
	const message = $derived(form && "message" in form && form.message ? form.message : null);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const created = $derived(form && "created" in form && form.created ? form.created : null);
	const email = $derived(form && "email" in form && typeof form.email === "string" ? form.email : "");
	const nom = $derived(form && "nom" in form && typeof form.nom === "string" ? form.nom : "");
</script>

<svelte:head>
	<title>Invités extérieurs — {data.evenement.titre} — {data.group.name} — Laccord</title>
</svelte:head>

<h1>Invités extérieurs et lien public</h1>
<p class="subject">« {data.evenement.titre} »</p>
<p class="note">
	Les réponses de ces personnes sont informatives : elles n'occupent aucune place de l'événement et ne changent pas le nombre d'inscrits affiché aux membres.
</p>

<section class="totaux" aria-labelledby="h-totaux">
	<h2 id="h-totaux">Invités extérieurs : totaux</h2>
	{#if data.totaux.lignes.length === 0}
		<p>Aucune réponse d'une personne extérieure pour le moment.</p>
	{:else}
		<table>
			<caption class="sr-only">Réponses des invités extérieurs (hors places de l'événement)</caption>
			<thead>
				<tr><th scope="col">Réponse</th><th scope="col">Personnes ayant répondu</th><th scope="col">Nombre de personnes</th></tr>
			</thead>
			<tbody>
				{#each data.totaux.lignes as ligne (ligne.reponse)}
					<tr>
						<th scope="row">{RESPONSE_LABELS[ligne.reponse as keyof typeof RESPONSE_LABELS] ?? ligne.reponse}</th>
						<td>{ligne.repondants}</td>
						<td>{ligne.personnes}</td>
					</tr>
				{/each}
			</tbody>
		</table>
		<p class="note">
			Capacité de l'événement : {data.evenement.placesMax === null ? "illimitée" : data.evenement.placesMax} places. Ces personnes n'occupent aucune place ;
			ces totaux restent affichés après l'effacement de leurs données (30 jours après la fin).
		</p>
	{/if}
</section>

<InvitationsSection
	invitations={data.invitations}
	now={new Date(data.now)}
	message={scope === "invites" ? message : null}
	error={scope === "invites" ? error : null}
	{email}
	{nom}
	subject="à cet événement (Je viens, Peut-être, Je ne viens pas, et le nombre de personnes)"
/>

{#if data.liens}
	<PublicLinksSection
		liens={data.liens}
		{created}
		message={scope === "liens" ? message : null}
		error={scope === "liens" ? error : null}
		minDate={data.minDate}
	/>
{:else}
	<p class="note">Seuls les administrateurs et les modérateurs du groupe peuvent créer un lien public pour cet événement.</p>
{/if}

<p><a class="standalone-link" href="/groupes/{data.group.id}/evenements/{data.evenement.id}">Retour à l'événement</a></p>

<style>
	.totaux {
		margin: 0 0 1.25rem;
	}

	.totaux table {
		border-collapse: collapse;
		max-width: 100%;
	}

	.totaux th,
	.totaux td {
		text-align: left;
		padding: 0.35rem 0.75rem;
		border-bottom: 1px solid var(--color-border);
	}

	.subject {
		margin: 0 0 0.5rem;
		overflow-wrap: break-word;
		color: var(--color-ink-soft);
	}

	.note {
		margin: 0 0 1rem;
		color: var(--color-ink-soft);
		font-size: 0.95rem;
	}
</style>
