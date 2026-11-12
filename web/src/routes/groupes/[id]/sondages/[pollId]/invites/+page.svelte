<script lang="ts">
	import InvitationsSection from "$lib/components/InvitationsSection.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const scope = $derived(form && "scope" in form ? form.scope : null);
	const message = $derived(form && "message" in form && form.message ? form.message : null);
	const error = $derived(form && "error" in form && form.error ? form.error : null);
	const email = $derived(form && "email" in form && typeof form.email === "string" ? form.email : "");
	const nom = $derived(form && "nom" in form && typeof form.nom === "string" ? form.nom : "");
	const mode = $derived(
		data.sondage.anonyme
			? "Le sondage est anonyme : vous voyez qui a répondu, jamais ce qu'il a répondu. Le choix de la personne est chiffré tant que le sondage court, puis mis sous scellé sans lien avec son adresse."
			: "Le sondage est nominatif : les administrateurs et modérateurs voient les choix de chaque personne invitée.",
	);
</script>

<svelte:head>
	<title>Invités extérieurs — {data.sondage.question} — {data.group.name} — Laccord</title>
</svelte:head>

<h1>Invités extérieurs</h1>
<p class="subject">« {data.sondage.question} »</p>
<p class="note">{mode} Leurs réponses sont comptées dans les résultats comme celles des membres.</p>

<InvitationsSection
	invitations={data.invitations}
	options={data.sondage.options}
	now={new Date(data.now)}
	message={scope === "invites" ? message : null}
	error={scope === "invites" ? error : null}
	{email}
	{nom}
	subject="à ce sondage (une réponse par personne)"
/>

<p><a class="standalone-link" href="/groupes/{data.group.id}/sondages/{data.sondage.id}">Retour au sondage</a></p>

<style>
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
