<script lang="ts">
	import { enhance } from "$app/forms";
	import { tick } from "svelte";
	import type { SubmitFunction } from "@sveltejs/kit";
	import type { HomeGroupResponse } from "@laccord/api/contract";
	import { groupColor, groupInitial } from "$lib/format";
	import ActionMenu from "./ActionMenu.svelte";
	import Icon from "./Icon.svelte";
	import IndicatorBubble from "./IndicatorBubble.svelte";
	import VisuallyHidden from "./VisuallyHidden.svelte";

	type Props = {
		groupe: HomeGroupResponse;
		/** Nombre de groupes épinglés (pour masquer « Descendre » sur le dernier). */
		pinnedCount?: number;
		/** Base des actions de formulaire (page d'accueil). */
		actionBase?: string;
	};

	let { groupe, pinnedCount = 0, actionBase = "/groupes" }: Props = $props();

	const triggerId = $derived(`menu-${groupe.groupId}`);
	const clickable = $derived(groupe.status === "ACTIF" || groupe.status === "SUSPENDU");
	const color = $derived(groupColor(groupe.groupId));
	let menu: ActionMenu | undefined = $state();

	const canMoveUp = $derived(groupe.epingle && (groupe.positionEpingle ?? 0) > 0);
	const canMoveDown = $derived(groupe.epingle && (groupe.positionEpingle ?? 0) < pinnedCount - 1);

	/** Après une action : on rend le focus au bouton du bloc (qui a pu changer de place), sinon au contenu principal. */
	const submit: SubmitFunction = () => {
		return async ({ update }) => {
			await update({ reset: false });
			// Le panneau ne se ferme qu'une fois l'action terminée : le retirer pendant l'envoi annulerait la soumission d'un formulaire non enhanced.
			menu?.hide();
			await tick();
			const target = document.getElementById(triggerId) ?? document.getElementById("contenu");
			target?.focus();
		};
	};

	function onContextMenu(event: MouseEvent): void {
		// Clic droit sur le bloc = ouvrir son menu (fiche accueil, section 6) ; jamais le seul moyen : le bouton « ⋯ » reste disponible.
		if (!clickable && groupe.status !== "EN_ATTENTE") return;
		event.preventDefault();
		void menu?.show();
	}
</script>

<li class="block {groupe.status.toLowerCase()}" data-group-id={groupe.groupId} oncontextmenu={onContextMenu}>
	{#if clickable}
		<a class="body link" href="/groupes/{groupe.groupId}">
			<span class="initial" style:background={color} aria-hidden="true">{groupInitial(groupe.name)}</span>
			<span class="text">
				<span class="name">{groupe.name}</span>
				{#if groupe.epingle}
					<span class="pin" aria-hidden="true"><Icon name="pin" size={16} /></span>
					<VisuallyHidden>(épinglé)</VisuallyHidden>
				{/if}
				<span class="info {groupe.ligneInfo.type.toLowerCase()}">{groupe.ligneInfo.texte}</span>
			</span>
			<IndicatorBubble indicateur={groupe.indicateur} />
		</a>
	{:else}
		<div class="body" aria-disabled={groupe.status === "EN_ATTENTE" ? "true" : undefined}>
			<span class="initial muted" aria-hidden="true">{groupInitial(groupe.name)}</span>
			<span class="text">
				<span class="name">{groupe.name}</span>
				<span class="info {groupe.ligneInfo.type.toLowerCase()}">
					{#if groupe.status === "EN_ATTENTE"}<span class="inline-icon" aria-hidden="true"><Icon name="clock" size={16} /></span>{/if}
					{#if groupe.status === "REFUSE"}<span class="inline-icon" aria-hidden="true"><Icon name="x" size={16} /></span>{/if}
					{groupe.ligneInfo.texte}
				</span>
			</span>
		</div>
	{/if}

	{#if groupe.status === "REFUSE"}
		<form method="post" action="{actionBase}?/acquitter" use:enhance={submit} class="ack">
			<input type="hidden" name="groupId" value={groupe.groupId} />
			<button type="submit" id={triggerId}>J'ai compris<VisuallyHidden> (retirer « {groupe.name} » de la liste)</VisuallyHidden></button>
		</form>
	{:else}
		<ActionMenu bind:this={menu} id={triggerId} label="Actions pour {groupe.name}">
			{#snippet children()}
				{#if groupe.status === "EN_ATTENTE"}
					<form method="post" action="{actionBase}?/annuler" use:enhance={submit}>
						<input type="hidden" name="groupId" value={groupe.groupId} />
						<button type="submit" class="item">Annuler ma demande d'adhésion</button>
					</form>
				{:else}
					<!-- Un membre suspendu ne peut ni marquer lu ni épingler (403 côté API) : ces entrées ne lui sont pas proposées. -->
					{#if groupe.status !== "SUSPENDU"}
						<form method="post" action="{actionBase}?/lire" use:enhance={submit}>
							<input type="hidden" name="groupId" value={groupe.groupId} />
							<button type="submit" class="item" disabled={groupe.nouveautes === 0} aria-describedby="{triggerId}-lu">
								Marquer comme lu
							</button>
						</form>
						{#if groupe.nouveautes === 0}
							<p class="hint" id="{triggerId}-lu">
								{groupe.actionsAttendues > 0
									? "Les actions en attente restent affichées jusqu'à ce qu'elles soient faites."
									: "Il n'y a aucune nouveauté à effacer."}
							</p>
						{:else if groupe.actionsAttendues > 0}
							<p class="hint" id="{triggerId}-lu">Les actions en attente restent affichées jusqu'à ce qu'elles soient faites.</p>
						{/if}

						<form method="post" action="{actionBase}?/{groupe.epingle ? 'desepingler' : 'epingler'}" use:enhance={submit}>
							<input type="hidden" name="groupId" value={groupe.groupId} />
							<button type="submit" class="item">{groupe.epingle ? "Désépingler" : "Épingler en haut"}</button>
						</form>

						{#if canMoveUp}
							<form method="post" action="{actionBase}?/monter" use:enhance={submit}>
								<input type="hidden" name="groupId" value={groupe.groupId} />
								<button type="submit" class="item">Monter</button>
							</form>
						{/if}
						{#if canMoveDown}
							<form method="post" action="{actionBase}?/descendre" use:enhance={submit}>
								<input type="hidden" name="groupId" value={groupe.groupId} />
								<button type="submit" class="item">Descendre</button>
							</form>
						{/if}

					{/if}

					<a class="item" href="/parametres/notifications#groupe-{groupe.groupId}">Paramètres de notification</a>
				{/if}
			{/snippet}
		</ActionMenu>
	{/if}
</li>

<style>
	.block {
		position: relative;
		display: flex;
		flex-wrap: wrap; /* texte agrandi : le menu « ⋯ » passe sous le groupe au lieu de lui voler sa largeur */
		align-items: stretch;
		gap: 0.25rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		padding: 0.25rem 0.5rem 0.25rem 0.25rem;
		font-size: 1.0625rem;
	}

	.block:hover {
		border-color: var(--color-muted-border);
	}

	.block.en_attente,
	.block.refuse {
		background: var(--color-sunken);
		color: var(--color-ink-soft);
		border-style: dashed;
	}

	.body {
		flex: 1 1 12rem;
		min-width: 0;
		display: flex;
		flex-wrap: wrap; /* texte agrandi : la pastille et le texte passent à la ligne au lieu d'écraser le nom en colonne d'une lettre */
		align-items: center;
		gap: 0.85rem;
		padding: 0.6rem 0.5rem;
		border-radius: 10px;
		color: inherit;
		text-decoration: none;
		min-height: 64px;
	}

	.body.link:hover .name {
		text-decoration: underline;
	}

	.initial {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border-radius: var(--radius-card);
		color: #fff;
		font-weight: 700;
		font-size: 1.35rem;
		flex-shrink: 0;
	}

	.initial.muted {
		background: var(--color-ink-soft);
	}

	.text {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1 1 8rem;
		position: relative;
	}

	.name {
		font-weight: 700;
		overflow-wrap: break-word;
	}

	.pin {
		position: absolute;
		top: 0.15rem;
		right: 0;
		color: var(--color-ink-soft);
	}

	.info {
		color: var(--color-ink-soft);
		font-size: 0.95rem;
		overflow-wrap: break-word;
	}

	.info.action {
		color: var(--color-warn-ink);
		font-weight: 600;
	}

	.inline-icon {
		vertical-align: -3px;
		margin-right: 0.2rem;
	}

	.hint {
		margin: 0.1rem 0.5rem 0.35rem;
		font-size: 0.85rem;
		color: var(--color-ink-soft);
		max-width: 20rem;
	}

	.ack {
		display: flex;
		align-items: center;
	}

	.ack button {
		min-height: 44px;
		padding: 0.4rem 0.9rem;
		border: 1px solid var(--color-accent);
		background: var(--color-surface);
		color: var(--color-accent-dark);
		border-radius: 10px;
		font-weight: 600;
		cursor: pointer;
	}

	.block :global(form) {
		display: contents;
	}

	/* Éléments du menu : cibles tactiles >= 44 px. */
	.block :global(.item) {
		display: flex;
		align-items: center;
		width: 100%;
		min-height: 44px;
		padding: 0.5rem 0.75rem;
		border: none;
		background: transparent;
		color: var(--color-ink);
		text-align: left;
		font: inherit;
		border-radius: 8px;
		cursor: pointer;
		text-decoration: none;
	}

	.block :global(.item:hover:not(:disabled)),
	.block :global(.item:focus-visible) {
		background: var(--color-sunken);
	}

	.block :global(.item:disabled) {
		color: var(--color-ink-soft);
		cursor: default;
	}

	/* Le lien du bloc couvre toute la surface cliquable sans imbriquer le bouton « ⋯ » dans un lien. */
	@media (max-width: 480px) {
		.block {
			font-size: 1rem;
		}
		.initial {
			width: 44px;
			height: 44px;
		}
	}
</style>
