<script lang="ts">
	import { initialsOf } from "$lib/format";
	import RoleForm from "$lib/components/RoleForm.svelte";
	import { isRole, ROLE_LABELS } from "$lib/roles";
	import type { PageData } from "./$types";

	let { data }: { data: PageData } = $props();
	const card = $derived(data.card);

	const NIVEAU_LABELS: Record<string, string> = { AVERTISSEMENT: "Avertissement", RESTRICTION: "Restriction", SUSPENSION: "Suspension", EXCLUSION: "Exclusion" };
	const monthYear = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "Europe/Paris" });
	const dayFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });
</script>

<svelte:head>
	<title>{card.name ?? "Membre"} — fiche d'un membre — Laccord</title>
</svelte:head>

<article class="card" aria-labelledby="fiche-nom">
	<span class="avatar" aria-hidden="true">{initialsOf(card.name, null)}</span>
	<h1 id="fiche-nom">{card.name ?? "Membre"}{#if card.self}<span class="you"> (vous)</span>{/if}</h1>
	<p class="since">Membre depuis {monthYear.format(new Date(card.membreDepuis))}</p>
	<p class="role">{isRole(card.role) ? ROLE_LABELS[card.role] : ""}</p>

	{#if data.roleMessage}
		<p class="status" role="status">
			{#if data.roleMessage === "modifie"}Le rôle a été modifié. {#if isRole(card.role)}Rôle actuel : {ROLE_LABELS[card.role]}.{/if}{:else}Cette personne avait déjà ce rôle : rien n'a changé.{/if}
		</p>
	{/if}

	{#if card.principalName}
		<p class="principal">Nom principal du compte (visible des administrateurs) : <strong>{card.principalName}</strong></p>
	{/if}

	{#if card.sanctionsEnCours && card.sanctionsEnCours.length > 0}
		<section aria-labelledby="h-sanctions">
			<h2 id="h-sanctions">Sanctions en cours</h2>
			<ul>
				{#each card.sanctionsEnCours as s, i (i)}
					<li>{NIVEAU_LABELS[s.niveau] ?? s.niveau}{s.expireAt ? `, jusqu'au ${dayFormat.format(new Date(s.expireAt))}` : ""}</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if data.suspendedTarget}
		<section aria-labelledby="role-suspendu" id="role">
			<h2 id="role-suspendu">Rôle dans le groupe</h2>
			<p class="suspended-note">
				{card.name ?? "Cette personne"} est suspendu pour le moment : son rôle ne peut pas être changé tant que la suspension dure.
				{#if card.role === "ADMINISTRATEUR"}Un administrateur suspendu n'est pas compté comme administrateur actif du groupe.{/if}
			</p>
		</section>
	{/if}

	{#if data.canManageRole && isRole(card.role)}
		<RoleForm
			groupId={data.groupId}
			userId={card.userId}
			name={card.name ?? "ce membre"}
			currentRole={card.role}
			self={card.self}
			onlyAdmin={data.onlyAdmin}
			transferHref={`/groupes/${data.groupId}/parametres/transfert`}
		/>
	{/if}

	<section aria-labelledby="h-actions">
		<h2 id="h-actions">Actions</h2>
		<p class="hint">Pour signaler un propos, utilisez le bouton « Signaler » sur la contribution concernée.</p>
		{#if card.actions.canModerate}
			<p><a class="standalone-link" href={`/groupes/${data.groupId}/moderation`}>Ouvrir le centre de modération</a></p>
		{/if}
	</section>
</article>

<p><a class="standalone-link" href={`/groupes/${data.groupId}?onglet=participants`}>Retour aux participants</a></p>

<style>
	.card {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 0.25rem;
		max-width: 28em;
		margin: 0 auto;
		padding: 1.25rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
	}
	.avatar {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 72px;
		height: 72px;
		border-radius: 50%;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		font-size: 1.6rem;
		font-weight: 800;
	}
	h1 {
		margin: 0.5rem 0 0;
		font-size: 1.5rem;
		overflow-wrap: break-word;
	}
	.you {
		font-weight: 400;
		color: var(--color-ink-soft);
	}
	.since,
	.role {
		margin: 0;
		color: var(--color-ink-soft);
	}
	.role {
		font-weight: 600;
	}
	.suspended-note {
		margin: 0;
		border-left: 4px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		padding: 0.4rem 0.7rem;
	}
	.status {
		margin: 0.5rem 0 0;
		border-left: 4px solid var(--color-accent);
		background: var(--color-tint);
		padding: 0.4rem 0.7rem;
		text-align: left;
		width: 100%;
	}
	.principal {
		margin: 0.75rem 0 0;
		border-left: 4px solid var(--color-accent);
		background: var(--color-tint);
		padding: 0.4rem 0.7rem;
		text-align: left;
	}
	section {
		width: 100%;
		margin-top: 1rem;
		text-align: left;
	}
	h2 {
		font-size: 1.05rem;
		margin: 0 0 0.3rem;
	}
	ul {
		margin: 0;
		padding-left: 1.2rem;
	}
	.hint {
		color: var(--color-ink-soft);
		margin: 0.2rem 0;
	}
</style>
