<script lang="ts">
	import { enhance } from "$app/forms";
	import type { ArgumentWithCountsResponse, BalanceResponse } from "@laccord/api/contract";
	import { plural } from "$lib/textHelpers";
	import { truncateForLinkLabel } from "$lib/text";
	import { argumentAuthorLabel } from "$lib/sujetView";
	import { sujetTabHref } from "$lib/sujetTabs";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import Icon from "./Icon.svelte";
	import VisuallyHidden from "./VisuallyHidden.svelte";

	/**
	 * Balance Pour / Contre (design-system.md §3) : deux blocs aux en-têtes colorés (icône + mot + compte), 3 raisons au plus par camp (R-651).
	 * Chaque raison ne porte qu'UN contrôle, « D'accord N » (nom complet : « D'accord 24, avec : <début> », qui commence par le texte visible) ; répondre, signaler,
	 * modifier, préciser et retirer vivent sur la page de la raison, atteinte par « Répondre ou signaler » dans la vue complète d'un camp.
	 */
	let {
		sujetId,
		balance,
		full = null,
		names,
		reactAction,
		canReact,
		highlightId = null,
	}: {
		sujetId: string;
		balance: BalanceResponse;
		/** Vue complète d'un camp (`?voir=`) : toutes les raisons de CE camp à la place de ses trois premières. */
		full?: { side: "pour" | "contre"; items: ArgumentWithCountsResponse[] } | null;
		names: ReadonlyMap<string, string | null>;
		reactAction: string;
		canReact: boolean;
		highlightId?: string | null;
	} = $props();

	const guard = createSubmitGuard();
	const allSides = $derived([
		{ key: "pour" as const, label: "Pour", icon: "check" as const, data: balance.pour, items: full?.side === "pour" ? full.items : balance.pour.shown },
		{ key: "contre" as const, label: "Contre", icon: "x" as const, data: balance.contre, items: full?.side === "contre" ? full.items : balance.contre.shown },
	]);
	// Vue complète d'un camp : seul ce camp est affiché (l'autre reste à un lien).
	const sides = $derived(full ? allSides.filter((side) => side.key === full.side) : allSides);
</script>

<div class="balance">
	{#each sides as side (side.key)}
		<section class="side {side.key}" aria-labelledby="h-side-{side.key}">
			<h3 id="h-side-{side.key}" class="side-head">
				<Icon name={side.icon} size={20} />
				<span>{side.label}</span>
				<span class="total">{side.data.totalCount}<VisuallyHidden> raisons</VisuallyHidden></span>
			</h3>
			{#if side.data.totalCount === 0}
				<p class="empty">Rien ici pour l'instant. Une raison, peut-être ?</p>
			{:else}
				<ul class="reasons">
					{#each side.items as arg (arg.id)}
						{@const label = arg.text ? truncateForLinkLabel(arg.text, 40) : "raison masquée"}
						<li class="reason" id="argument-{arg.id}" tabindex="-1" class:fresh={highlightId === arg.id}>
							{#if arg.withdrawnTextCleared}
								<p class="text muted">Retiré par son auteur</p>
							{:else if arg.isMasked && arg.text === null}
								<p class="text muted">{arg.maskedReason}</p>
							{:else}
								{#if arg.isMasked}<p class="masked">{arg.maskedReason} Visible parce que vous modérez.</p>{/if}
								<p class="text" data-ugc>{arg.text}</p>
							{/if}
							{#if !arg.withdrawnTextCleared}
								<div class="row">
									<p class="meta">
										<span data-ugc>{argumentAuthorLabel(arg, names)}</span>
										{#if arg.replyCount > 0}<span> · {plural(arg.replyCount, "réponse", "réponses")}</span>{/if}
									</p>
									{#if canReact}
										<form method="post" action={reactAction} use:enhance={(input) => guard.wrap(undefined, { keepFocus: true })(input)}>
											<input type="hidden" name="argumentId" value={arg.id} />
											<input type="hidden" name="type" value="D_ACCORD" />
											<button
												type="submit"
												class="agree"
												aria-pressed={arg.ownReaction === "D_ACCORD"}
												aria-label="D'accord {arg.dAccordCount}, avec : {label}"
											>
												<Icon name="check" size={18} />
												<span>D'accord {arg.dAccordCount}</span>
											</button>
										</form>
									{:else}
										<p class="count">D'accord {arg.dAccordCount}</p>
									{/if}
									{#if full}
										<a class="more-link" href="/sujets/{sujetId}/raisons/{arg.id}" aria-label="Répondre ou signaler : {label}">Répondre ou signaler</a>
									{/if}
								</div>
							{:else}
								<p class="meta"><span data-ugc>{argumentAuthorLabel(arg, names)}</span></p>
							{/if}
						</li>
					{/each}
				</ul>
				{#if full?.side === side.key}
					<p class="all"><a class="standalone-link" href={sujetTabHref(sujetId, "debat")}>Retour à la balance</a></p>
				{:else if side.data.totalCount > 0}
					<p class="all">
						<a class="standalone-link" href={sujetTabHref(sujetId, "debat", { voir: side.key })} aria-label="Tout voir et répondre, raisons {side.key}">Tout voir et répondre</a>
					</p>
				{/if}
			{/if}
		</section>
	{/each}
</div>

<style>
	.balance {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--space-4);
	}

	@media (min-width: 45rem) {
		.balance {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			align-items: start;
		}
	}

	.side {
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		overflow: hidden;
	}

	.side-head {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		margin: 0;
		padding: var(--space-2) var(--space-3);
		font-size: var(--text-body);
		border-bottom: 3px solid currentColor;
	}

	.side.pour .side-head {
		color: var(--color-pour);
	}

	.side.contre .side-head {
		color: var(--color-contre);
	}

	.side-head .total {
		margin-left: auto;
		font-weight: 800;
	}

	.empty {
		margin: 0;
		padding: var(--space-3);
		color: var(--color-ink-soft);
	}

	.reasons {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.reason {
		padding: var(--space-3);
		border-top: 1px solid var(--color-border);
		overflow-wrap: break-word;
	}

	.reason:first-child {
		border-top: 0;
	}

	.reason.fresh {
		background: var(--color-tint);
		outline: 3px solid var(--color-accent);
		outline-offset: -3px;
	}

	.text {
		margin: 0;
		font-weight: 600;
		color: var(--color-ink);
	}

	.text.muted {
		font-weight: 400;
		font-style: italic;
		color: var(--color-ink-soft);
	}

	.masked {
		margin: 0 0 var(--space-1);
		padding: 0.3rem 0.6rem;
		border: 1px solid var(--color-warning-border);
		border-radius: 6px;
		background: var(--color-warning-bg);
		color: var(--color-ink);
		font-size: var(--text-small);
	}

	.meta {
		flex: 1 1 8rem;
		min-width: 0;
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-1) var(--space-3);
		margin-top: var(--space-1);
	}

	.row form {
		margin: 0;
	}

	.agree {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-height: 44px;
		padding: 0 var(--space-3);
		border: 2px solid var(--color-muted-border);
		border-radius: var(--radius-pill);
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	.agree:hover {
		background: var(--color-sunken);
	}

	.agree[aria-pressed="true"] {
		border: 3px solid var(--color-accent-dark);
		background: var(--color-tint);
		color: var(--color-accent-dark);
		font-weight: 800;
	}

	.count {
		margin: 0;
		font-weight: 600;
	}

	.more-link {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
	}

	.all {
		margin: 0;
		padding: 0 var(--space-3) var(--space-2);
		border-top: 1px solid var(--color-border);
	}
</style>
