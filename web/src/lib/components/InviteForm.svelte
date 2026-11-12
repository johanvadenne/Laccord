<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { onMount, tick } from "svelte";
	import { formatLongDate } from "$lib/dates";
	import type { InviteLink } from "$lib/dialogPayload";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import HelpButton from "./HelpButton.svelte";
	import InviteLinkRow from "./InviteLinkRow.svelte";
	import StatusMessage from "./StatusMessage.svelte";

	/**
	 * Invitation : TOUS les liens ACTIFS du groupe s'affichent dès l'ouverture, un par ligne (champ en lecture seule, « Copier », « Partager »
	 * quand le navigateur sait partager, « Désactiver ce lien » avec confirmation). Aucun lien n'est JAMAIS créé sans action explicite :
	 * sans lien actif, une phrase et « Créer un lien » ; avec un lien, « Nouveau lien » en second plan (il N'invalide PAS les autres : le
	 * dire, puis laisser chacun se désactiver). Même composant et mêmes actions (`?/generate`, `?/revoke`) pour la page
	 * `/groupes/[id]/inviter` et la boîte. Un envoi en cours désactive les boutons : un double clic ne crée qu'un lien.
	 */
	let {
		invitations,
		form,
		submit,
		base = "",
	}: {
		invitations: InviteLink[];
		form?: { error?: string; revoked?: boolean; invitation?: unknown } | null;
		submit?: SubmitFunction;
		/** Adresse de la page porteuse des actions (la boîte poste vers `/groupes/{id}/inviter`) ; vide = page courante. */
		base?: string;
	} = $props();

	const uid = Math.random().toString(36).slice(2, 8);
	const guard = createSubmitGuard();
	let hydrated = $state(false);
	let canShare = $state(false);
	let notice = $state("");
	let root: HTMLElement | undefined = $state();

	// Faux une fois le composant démonté (boîte fermée ou rouverte sur autre chose pendant l'envoi) : plus rien à annoncer ni à refocaliser.
	let alive = true;
	onMount(() => {
		hydrated = true;
		canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
		return () => {
			alive = false;
		};
	});

	// Sans JavaScript, le résultat de l'action revient dans `form` ; avec JavaScript, `notice` porte la phrase exacte.
	const message = $derived(notice || (form?.revoked ? "Ce lien est désactivé." : form?.invitation ? "Lien d'invitation créé." : ""));

	/** Annonce une phrase ; une phrase identique à la précédente est retirée puis remise pour être ré-annoncée. */
	async function say(text: string) {
		notice = "";
		await tick();
		notice = text;
	}

	/** Nom du champ : unique même si deux liens ont été créés le même jour (numéro, puis date de création). */
	function labelOf(link: InviteLink, index: number): string {
		if (invitations.length < 2) return "Lien d'invitation";
		const created = link.createdAt ? `, créé le ${formatLongDate(link.createdAt)}` : "";
		return `Lien d'invitation ${index + 1} sur ${invitations.length}${created}`;
	}

	type Intent = "revoke" | "generate";

	/** Fonction d'envoi d'une action : garde contre la double soumission, annonce du résultat, puis focus sur un élément qui existe. */
	function enhanceFor(intent: Intent): SubmitFunction {
		return async (input) => {
			const before = invitations.length;
			const inner = await guard.wrap(submit)(input);
			if (!inner) return;
			return async (options) => {
				await inner(options);
				if (!alive) return;
				await tick();
				if (!alive) return;
				// Échec de l'action, ou du rechargement des liens (message d'erreur déjà affiché) : rien à annoncer ni à refocaliser.
				if (options.result.type !== "success" || form?.error) return;
				const now = invitations.length;
				if (intent === "revoke") {
					// Le bouton qui avait le focus a disparu : le lien suivant, sinon « Créer un lien ».
					const next = root?.querySelector<HTMLElement>("[data-invite-input]") ?? root?.querySelector<HTMLElement>("[data-invite-create]");
					next?.focus();
					await say(now === 0 ? "Ce lien est désactivé." : now === 1 ? "Ce lien est désactivé. Un autre lien reste actif." : `Ce lien est désactivé. ${now} autres liens restent actifs.`);
				} else {
					root?.querySelector<HTMLElement>("[data-invite-input]")?.focus();
					await say(
						before === 0
							? "Lien d'invitation créé."
							: before === 1
								? "Nouveau lien créé. Le lien précédent reste valable tant que vous ne le désactivez pas."
								: "Nouveau lien créé. Les liens précédents restent valables tant que vous ne les désactivez pas.",
					);
				}
			};
		};
	}

	const revoke = enhanceFor("revoke");
	const generate = enhanceFor("generate");
</script>

<div class="invite add-form" bind:this={root}>
	<StatusMessage message={form?.error} tone="error" nonce={form} focusable id="invite-error-{uid}" />
	<!-- Région de statut toujours présente : le texte y est injecté (une région créée avec son texte n'est pas annoncée). -->
	<StatusMessage message={message} tone="success" id="invite-status-{uid}" />

	{#if invitations.length > 0}
		<div class="hint" id="invite-hint-{uid}">
			{invitations.length > 1 ? "Partagez ces liens avec les personnes à inviter." : "Partagez ce lien avec les personnes à inviter."}
			<HelpButton
				id="aide-invitation-{uid}"
				subject="le lien d'invitation"
				text="Toute personne qui a ce lien peut demander à rejoindre le groupe ; vous acceptez ensuite chaque demande. Un lien reste valable jusqu'à sa désactivation."
			/>
		</div>
		{#each invitations as link, index (link.id)}
			<InviteLinkRow
				{link}
				label={labelOf(link, index)}
				{hydrated}
				{canShare}
				pending={guard.pending}
				{revoke}
				revokeAction="{base}?/revoke"
				describedBy="invite-hint-{uid}"
				onsay={say}
			/>
		{/each}
		<form method="post" action="{base}?/generate" use:enhance={generate} class="inline">
			<button type="submit" class="btn ghost small" aria-describedby="invite-new-{uid}" aria-disabled={guard.pending ? "true" : undefined}>Nouveau lien</button>
			<span class="sr-only" id="invite-new-{uid}">Les liens actuels restent valables tant que vous ne les désactivez pas.</span>
		</form>
	{:else}
		<p class="none">Aucun lien d'invitation n'est actif.</p>
		<form method="post" action="{base}?/generate" use:enhance={generate} class="inline">
			<button type="submit" class="btn" data-invite-create aria-disabled={guard.pending ? "true" : undefined}>Créer un lien</button>
		</form>
	{/if}
</div>

<style>
	.inline {
		margin: 0;
	}

	.none {
		margin: 0;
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
