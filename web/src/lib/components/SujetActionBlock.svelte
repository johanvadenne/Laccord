<script lang="ts">
	import { enhance } from "$app/forms";
	import type { ResponsableDto, SujetResponse, VoteInteretSummaryResponse, AvisSummaryResponse } from "@laccord/api/contract";
	import { contribHref } from "$lib/contribOptions";
	import { deadlineOf, describeRemaining } from "$lib/projectSections";
	import { actionUrl } from "$lib/sujetActions";
	import { sujetTabHref, type SujetTab } from "$lib/sujetTabs";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { plural } from "$lib/textHelpers";
	import AvisChoice from "./AvisChoice.svelte";
	import Icon from "./Icon.svelte";
	import StatusChip from "./StatusChip.svelte";

	/**
	 * Bloc d'action UNIQUE de l'étape (tranche 20, A-3) : une carte teintée avec UN seul bouton plein ; les autres actions du bloc sont
	 * secondaires. Les actions interdites au rôle sont ABSENTES du rendu (jamais grisées) ; l'API refuse de toute façon.
	 */
	let {
		sujet,
		tab,
		isActive,
		isAdmin,
		isAdminOrModo,
		isAuthor,
		projectClosed,
		canAdd,
		voteSummary,
		avisSummary,
		pendingDesignation,
		refuseError = null,
	}: {
		sujet: SujetResponse;
		tab: SujetTab;
		isActive: boolean;
		isAdmin: boolean;
		isAdminOrModo: boolean;
		isAuthor: boolean;
		projectClosed: boolean;
		canAdd: boolean;
		voteSummary: VoteInteretSummaryResponse | null;
		avisSummary: AvisSummaryResponse | null;
		/** Désignation de responsable qui attend la réponse de CETTE personne. */
		pendingDesignation: ResponsableDto | null;
		refuseError?: string | null;
	} = $props();

	const guard = createSubmitGuard();
	const deadline = $derived(describeRemaining(deadlineOf(sujet), new Date()));
	const submitted = (name: string) => actionUrl(name, tab);
	const wrap = (input: Parameters<ReturnType<typeof guard.wrap>>[0]) => guard.wrap()(input);
	const voteCount = $derived(voteSummary?.participantCount ?? 0);
</script>

{#if projectClosed}
	<!-- Projet clos : lecture seule, aucune action de création ni de vote n'est rendue. -->
{:else if sujet.status === "EN_ATTENTE_VALIDATION"}
	<section class="block" aria-labelledby="h-block">
		<h2 id="h-block">{isAdminOrModo ? "Cette proposition attend une décision" : "En attente de validation"}</h2>
		{#if isAdminOrModo}
			<form method="post" action={submitted("validate")} use:enhance={wrap}>
				<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Valider</button>
			</form>
			<details class="refuse" open={refuseError !== null}>
				<summary class="btn secondary">Refuser</summary>
				<form method="post" action={submitted("refuse")} class="add-form" novalidate use:enhance={wrap}>
					<div class="field">
						<label class="lbl" for="motif">Motif du refus</label>
						<textarea id="motif" name="motif" rows="3" aria-invalid={refuseError ? "true" : undefined} aria-describedby={refuseError ? "motif-error" : undefined}></textarea>
						{#if refuseError}<p id="motif-error" class="field-error" role="alert">{refuseError}</p>{/if}
					</div>
					<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Envoyer le refus</button>
				</form>
			</details>
		{:else}
			<p role="status">{isAuthor ? "Votre proposition est en attente de validation." : "En attente de validation."}</p>
		{/if}
	</section>
{:else if sujet.status === "PROPOSE"}
	<section class="block" aria-labelledby="h-block">
		<h2 id="h-block">Le sujet est prêt</h2>
		{#if isAdmin}
			<form method="post" action={submitted("openDebat")} use:enhance={wrap}>
				<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Ouvrir le débat</button>
			</form>
			<form method="post" action={submitted("openVoteInteret")} use:enhance={wrap}>
				<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Consulter le groupe d'abord</button>
			</form>
		{:else}
			<p>Le débat n'est pas encore ouvert.</p>
		{/if}
	</section>
{:else if sujet.status === "VOTE_INTERET" && isActive && voteSummary}
	<section class="block" aria-labelledby="h-block">
		<h2 id="h-block">Faut-il en discuter ?</h2>
		<p class="secret"><StatusChip label="Vote secret" icon="lock" tone="neutral" /></p>
		<form method="post" action={submitted("voteInteret")} class="choices" role="group" aria-labelledby="h-block" use:enhance={(input) => guard.wrap(undefined, { keepFocus: true })(input)}>
			<button type="submit" name="valeur" value="OUI" class="choice" aria-pressed={voteSummary.ownVote === "OUI"} aria-disabled={guard.pending ? "true" : undefined}>
				<Icon name="check" size={22} /><span>Oui</span>
			</button>
			<button type="submit" name="valeur" value="NON" class="choice" aria-pressed={voteSummary.ownVote === "NON"} aria-disabled={guard.pending ? "true" : undefined}>
				<Icon name="x" size={22} /><span>Non</span>
			</button>
		</form>
		<p class="count">{voteCount === 0 ? "Personne n'a encore répondu." : voteCount === 1 ? "1 personne a répondu." : `${voteCount} personnes ont répondu.`}</p>
	</section>
{:else if sujet.status === "DEBAT" && isActive}
	<section class="block" aria-labelledby="h-block">
		<h2 id="h-block">Votre avis pour l'instant</h2>
		<AvisChoice action={submitted("avis")} current={avisSummary?.ownValeur ?? null} />
		{#if canAdd}
			<a class="btn add" href={contribHref(sujet.id, { onglet: tab })} data-contrib>
				<Icon name="plus" size={20} /><span>Ajouter</span>
			</a>
		{/if}
	</section>
{:else if sujet.status === "RELECTURE"}
	<section class="block" aria-labelledby="h-block">
		<h2 id="h-block">Le compte rendu est prêt</h2>
		<a class="btn" href="/sujets/{sujet.id}/compte-rendu">Relire le compte rendu</a>
	</section>
{:else if sujet.status === "VOTE_FINAL"}
	<section class="block" aria-labelledby="h-block">
		<h2 id="h-block">Le vote final est ouvert</h2>
		{#if isActive}
			<p class="chips">
				<StatusChip label="Vote secret" icon="lock" tone="neutral" />
				{#if deadline}<StatusChip label={deadline.charAt(0).toUpperCase() + deadline.slice(1)} icon="clock" tone="action" />{/if}
			</p>
			<a class="btn" href="/sujets/{sujet.id}/vote-final">Voter</a>
		{:else}
			<p>Résultat à la clôture.</p>
		{/if}
	</section>
{:else if sujet.status === "VALIDE" || sujet.status === "REALISATION"}
	<section class="block" aria-labelledby="h-block">
		<h2 id="h-block">{sujet.status === "VALIDE" ? "Le sujet est validé" : "La réalisation est en cours"}</h2>
		{#if pendingDesignation && isActive}
			<p>On vous propose d'être responsable de ce sujet.</p>
			<form method="post" action={submitted("repondreResponsable")} use:enhance={wrap}>
				<input type="hidden" name="responsableId" value={pendingDesignation.id} />
				<input type="hidden" name="accept" value="true" />
				<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Accepter</button>
			</form>
			<form method="post" action={submitted("repondreResponsable")} use:enhance={wrap}>
				<input type="hidden" name="responsableId" value={pendingDesignation.id} />
				<input type="hidden" name="accept" value="false" />
				<button type="submit" class="btn secondary" aria-disabled={guard.pending ? "true" : undefined}>Refuser</button>
			</form>
		{:else if sujet.status === "REALISATION" && isActive}
			<a class="btn" href={sujetTabHref(sujet.id, "taches")}>Je peux aider</a>
		{:else if sujet.status === "VALIDE" && isAdmin}
			<a class="btn" href={sujetTabHref(sujet.id, "taches")}>Désigner un responsable</a>
		{:else}
			<p>Validé par le vote final.</p>
		{/if}
		{#if sujet.status === "VALIDE"}<p class="link"><a class="standalone-link" href="/sujets/{sujet.id}/vote-final">Résultat du vote</a></p>{/if}
	</section>
{:else if sujet.status === "REFUSE_AU_VOTE"}
	<section class="block" aria-labelledby="h-block">
		<h2 id="h-block">Refusé au vote</h2>
		<p class="link"><a class="standalone-link" href="/sujets/{sujet.id}/vote-final">Résultat du vote</a></p>
	</section>
{/if}

<style>
	.block {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--space-3);
		margin: 0 0 var(--space-4);
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--color-accent);
		border-radius: var(--radius-card);
		background: var(--color-tint);
	}

	.block h2 {
		margin: 0;
		font-size: var(--text-section);
		line-height: var(--leading-title);
	}

	.block p {
		margin: 0;
	}

	.block form {
		margin: 0;
		align-self: stretch;
	}

	.block :global(.btn) {
		align-self: stretch;
	}

	.add {
		align-self: flex-start;
	}

	@media (max-width: 22rem) {
		.block {
			padding: var(--space-2);
		}

		.add {
			padding: 0.5rem 0.6rem;
		}

		.add :global(svg) {
			display: none;
		}
	}

	.choices {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--space-2);
	}

	.choice {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.5rem;
		min-height: 64px;
		padding: 0.35rem 0.5rem;
		border: 2px solid var(--color-muted-border);
		border-radius: var(--radius-button);
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.choice:hover {
		background: var(--color-sunken);
	}

	.choice[aria-pressed="true"] {
		border: 4px solid var(--color-accent-dark);
		font-weight: 800;
	}

	.chips,
	.secret {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.refuse {
		align-self: stretch;
	}

	.refuse > summary {
		cursor: pointer;
		list-style: none;
	}

	.refuse > summary::-webkit-details-marker {
		display: none;
	}

	.refuse[open] > summary {
		margin-bottom: var(--space-3);
	}

	.field-error {
		color: var(--color-error);
		font-weight: 600;
	}
</style>
