<script lang="ts">
	import { enhance } from "$app/forms";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import StatusChip from "$lib/components/StatusChip.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import VisuallyHidden from "$lib/components/VisuallyHidden.svelte";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import { truncateForLinkLabel } from "$lib/text";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const guard = createSubmitGuard();
	const error = $derived(form && "error" in form && typeof form.error === "string" ? form.error : null);
	const notice = $derived(form && "validated" in form ? "Le point d'accord est validé." : null);
</script>

<svelte:head>
	<title>{data.sujet ? `Autres points d'accord · ${data.sujet.title} · Laccord` : "Points d'accord · Laccord"}</title>
</svelte:head>

{#if data.forbidden || !data.sujet}
	<h1>Points d'accord</h1>
	<p class="field-error" role="alert">Ce sujet est introuvable, ou vous n'y avez pas accès.</p>
{:else}
	<FormErrorFocus {form} />
	<PageHead backHref="/sujets/{data.sujet.id}" backLabel="Retour au sujet {data.sujet.title}" kicker={data.sujet.title} title="Autres points d'accord" />
	<StatusMessage tone="success" message={notice} focusable nonce={form} />
	<StatusMessage tone="error" message={error} focusable nonce={form} />

	{#if data.others.length === 0}
		<p class="hint">Aucun autre point d'accord pour l'instant.</p>
	{:else}
		<ul class="points">
			{#each data.others as point (point.argumentId)}
				{@const label = truncateForLinkLabel(point.argumentText, 40)}
				<li>
					<a class="text" href="/sujets/{data.sujet.id}/raisons/{point.argumentId}"><span data-ugc>{point.argumentText}</span></a>
					<div class="row">
						<p class="meta">
							{#if point.statut === "VALIDE"}<StatusChip label="Validé" icon="circle-check" tone="ok" />{:else}<VisuallyHidden>En cours.</VisuallyHidden>{/if}
							<span>Pour {point.pour.dAccord}/{point.pour.dAccord + point.pour.pasDAccord}, contre {point.contre.dAccord}/{point.contre.dAccord + point.contre.pasDAccord}</span>
						</p>
						{#if data.isAdminOrModo && point.statut === "EN_COURS"}
							<form method="post" action="?/validerPointAccord" use:enhance={(input) => guard.wrap()(input)}>
								<input type="hidden" name="argumentId" value={point.argumentId} />
								<button type="submit" class="btn small secondary" aria-label="Valider le point d'accord : {label}">Valider</button>
							</form>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
{/if}

<style>
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
		max-width: 36em;
	}

	.hint {
		margin: 0;
		color: var(--color-ink-soft);
	}

	.points {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		max-width: 40rem;
	}

	.points li {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0;
		padding: var(--space-1) var(--space-3);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
	}

	.text {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		font-weight: 600;
		overflow-wrap: break-word;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0 var(--space-2);
		width: 100%;
	}

	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-1) var(--space-2);
		margin: 0;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
	}

	.points form {
		margin: 0;
	}
</style>
