<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { tick } from "svelte";
	import { requestsTitle } from "$lib/groupTab";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import Icon from "./Icon.svelte";

	/**
	 * Bandeau « N demandes à traiter » (administrateur actif SEULEMENT : la page ne le rend pas pour les autres, et l'API refuse les
	 * décisions d'un non-administrateur). Fermé, il montre le nombre ; ouvert, une ligne par demande avec « Accepter » et « Refuser »
	 * aux noms complets. Formulaires natifs (actions valider / refuser de la page du groupe, validate / refuse de la page de
	 * repli) : ils fonctionnent sans JavaScript. Avec JavaScript, le focus ne se perd pas : il va sur la demande suivante, sinon sur la liste.
	 * Pas de bandeau quand il n'y a aucune demande (pas de phrase « aucune demande »).
	 */
	let {
		requests,
		open = $bindable(false),
		accept = "?/valider",
		refuse = "?/refuser",
		allHref,
		afterEmptyId = "liste-membres",
	}: {
		requests: Array<{ membershipId: string; userName: string | null; principalName?: string | null }>;
		open?: boolean;
		accept?: string;
		refuse?: string;
		/** Lien « Toutes les demandes » (page de repli) ; absent sur la page de repli elle-même. */
		allHref?: string;
		/** Élément qui reçoit le focus quand la dernière demande est traitée. */
		afterEmptyId?: string;
	} = $props();

	let summary: HTMLElement | undefined = $state();

	// Double clic sur « Accepter » : le second envoi est annulé (il échouerait : demande déjà décidée) tant que le premier n'est pas traité.
	const guard = createSubmitGuard();

	// Le focus ne bouge QUE si la décision a réussi : après un échec, il reste sur le bouton et l'erreur est annoncée (FormErrorFocus).
	const decide: SubmitFunction = guard.wrap(({ formElement }) => {
		const item = formElement.closest("li");
		const neighbour = item?.nextElementSibling ?? item?.previousElementSibling ?? null;
		const neighbourId = neighbour?.id ?? null;
		return async ({ update, result }) => {
			await update();
			if (result.type !== "success") return;
			await tick();
			const next = neighbourId ? document.getElementById(neighbourId)?.querySelector<HTMLElement>("button") : null;
			if (next) next.focus();
			else if (summary?.isConnected) summary.focus();
			else document.getElementById(afterEmptyId)?.focus();
		};
	});

	const nameOf = (request: { userName: string | null }) => request.userName ?? "ce membre";
</script>

{#if requests.length > 0}
	<details class="banner" bind:open>
		<summary bind:this={summary}>
			<span class="ico"><Icon name="user-check" size={22} /></span>
			<span class="count">{requestsTitle(requests.length)}</span>
			<span class="chev"><Icon name="chevron-down" size={18} /></span>
		</summary>
		<ul class="requests">
			{#each requests as request (request.membershipId)}
				<li id="demande-{request.membershipId}">
					<span class="who"><span data-ugc>{request.userName ?? "(nom non renseigné)"}</span>{#if request.principalName} <span class="muted" data-ugc>({request.principalName})</span>{/if}</span>
					<span class="request-actions">
						<form method="post" action={accept} use:enhance={decide}>
							<input type="hidden" name="membershipId" value={request.membershipId} />
							<button type="submit" class="btn small" aria-disabled={guard.pending ? "true" : undefined}>Accepter<span class="sr-only"> la demande de {nameOf(request)}</span></button>
						</form>
						<form method="post" action={refuse} use:enhance={decide}>
							<input type="hidden" name="membershipId" value={request.membershipId} />
							<button type="submit" class="btn secondary small" aria-disabled={guard.pending ? "true" : undefined}>Refuser<span class="sr-only"> la demande de {nameOf(request)}</span></button>
						</form>
					</span>
				</li>
			{/each}
		</ul>
		{#if allHref}<p class="all"><a class="standalone-link" href={allHref}>Toutes les demandes</a></p>{/if}
	</details>
{/if}

<style>
	.banner {
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: var(--radius-card);
		color: var(--color-ink);
		margin: 0 0 var(--space-4);
	}

	summary {
		display: flex;
		align-items: center;
		/* Gaps et marges serrés : à 200 % sur 320 px, « demandes » doit tenir à côté de l'icône et du chevron. */
		gap: var(--space-2);
		min-height: 56px;
		padding: var(--space-2) var(--space-3);
		font-weight: 700;
		cursor: pointer;
		list-style: none;
		border-radius: var(--radius-card);
	}

	summary::-webkit-details-marker {
		display: none;
	}

	.ico {
		display: inline-flex;
	}

	/* Écran très étroit (320 px, ou zoom 200 % et plus) : l'icône décorative cède sa place au texte, qui ne se coupe jamais au milieu d'un mot. */
	@media (max-width: 22rem) {
		.ico {
			display: none;
		}
	}

	.count {
		flex: 1 1 auto;
		min-width: 0;
		overflow-wrap: break-word;
	}

	.chev {
		display: inline-flex;
		transition: transform 0.15s;
	}

	details[open] .chev {
		transform: rotate(180deg);
	}

	.requests {
		list-style: none;
		margin: 0;
		padding: 0 var(--space-4) var(--space-2);
	}

	.requests li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2) var(--space-3);
		padding: var(--space-2) 0;
		border-top: 1px solid var(--color-warning-border);
	}

	.who {
		flex: 1 1 8rem;
		min-width: 0;
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.muted {
		font-weight: 400;
		color: var(--color-ink-soft);
	}

	.request-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	.request-actions form {
		margin: 0;
	}

	.all {
		margin: 0;
		padding: 0 var(--space-4) var(--space-2);
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
