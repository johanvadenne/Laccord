<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import { tick } from "svelte";
	import type { PublicLinkSummaryDto } from "@laccord/api/contract";
	import { formatDateTime } from "$lib/announcements";
	import { keepFocus } from "$lib/keepFocus";
	import { LINK_STATUS_LABELS, linkExpiryText } from "$lib/externalAccess";

	// Lien public en LECTURE SEULE (affiche, site de la mairie...) : création avec échéance facultative, jeton affiché UNE fois,
	// liste (statut dit en toutes lettres) et désactivation. Fonctionne sans JavaScript : formulaires HTML classiques.
	let {
		liens,
		created = null,
		message = null,
		error = null,
		minDate,
	}: {
		liens: PublicLinkSummaryDto[];
		/** Lien qui vient d'être créé : son adresse complète n'est affichée qu'une fois. */
		created?: { url: string } | null;
		message?: string | null;
		error?: string | null;
		/** Plus petite échéance proposée (aujourd'hui, AAAA-MM-JJ). */
		minDate: string;
	} = $props();

	// Après la création, le focus va sur le bloc du nouveau lien (le jeton n'est affiché qu'une fois) ; sinon sur le bouton utilisé.
	const afterCreate: SubmitFunction = (input) => {
		const keep = keepFocus(input);
		return async (result) => {
			if (typeof keep === "function") await keep(result);
			await tick();
			document.querySelector<HTMLElement>("[data-new-link]")?.focus({ preventScroll: false });
		};
	};

	// Le résultat d'une copie est lié AU LIEN copié : un autre lien (nouvelle création) ou une autre action ne garde pas « Lien copié. ».
	let copyResult = $state<{ url: string; text: string } | null>(null);
	const copyState = $derived(created && copyResult?.url === created.url ? copyResult.text : "");
	async function copy(url: string) {
		try {
			await navigator.clipboard.writeText(url);
			copyResult = { url, text: "Lien copié." };
		} catch {
			copyResult = { url, text: "Copie impossible : sélectionnez le lien puis copiez-le." };
		}
	}
</script>

<section class="links" aria-labelledby="h-liens">
	<h2 id="h-liens">Lien public en lecture seule</h2>
	<p class="hint">
		Pour une affiche ou le site de la mairie : toute personne qui a le lien voit le titre, le texte, la date et le lieu — jamais un nom de
		membre, un nombre de participants ni un bouton de réponse. Vous pouvez le désactiver à tout moment.
	</p>

	<form method="post" action="?/creerLien" use:enhance={afterCreate} class="create">
		<div class="field">
			<label for="lien-echeance">Expire le <span class="hint-inline">(facultatif)</span></label>
			<input id="lien-echeance" name="echeance" type="date" min={minDate} aria-describedby="lien-echeance-aide" />
			<p class="hint" id="lien-echeance-aide">Sans date, le lien reste actif jusqu'à sa désactivation (ou jusqu'au retrait de l'élément).</p>
		</div>
		<button type="submit">Créer un lien public</button>
	</form>

	{#if created}
		<div class="created" role="group" aria-labelledby="h-nouveau" data-new-link tabindex="-1">
			<h3 id="h-nouveau">Votre nouveau lien</h3>
			<p><strong>Copiez-le maintenant : il ne sera plus affiché ensuite.</strong> Seule une empreinte en est conservée.</p>
			<label for="lien-url">Adresse du lien</label>
			<input id="lien-url" type="text" readonly value={created.url} onfocus={(e) => e.currentTarget.select()} />
			<button type="button" class="secondary" onclick={() => copy(created.url)}>Copier le lien</button>
			<p class="copy" role="status">{copyState}</p>
		</div>
	{/if}

	<p class="status" role="status">{message ?? ""}</p>
	{#if error}<p class="field-error" role="alert">{error}</p>{/if}

	{#if liens.length === 0}
		<p class="empty">Aucun lien public pour le moment.</p>
	{:else}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex : zone défilante focalisable pour le clavier (WCAG 2.1.1) -->
		<div class="table-scroll" role="region" aria-label="Tableau des liens publics" tabindex="0">
			<table>
				<caption>Liens publics de cet élément</caption>
				<thead>
					<tr>
						<th scope="col">Créé le</th>
						<th scope="col">Statut</th>
						<th scope="col">Échéance</th>
						<th scope="col">Action</th>
					</tr>
				</thead>
				<tbody>
					{#each liens as lien (lien.id)}
						<tr>
							<th scope="row">{formatDateTime(lien.createdAt)}</th>
							<td>{LINK_STATUS_LABELS[lien.statut]}</td>
							<td>{linkExpiryText(lien)}</td>
							<td>
								{#if lien.statut === "ACTIF"}
									<form method="post" action="?/desactiverLien" use:enhance={keepFocus}>
										<input type="hidden" name="linkId" value={lien.id} />
										<button type="submit" class="secondary" aria-label="Désactiver le lien créé le {formatDateTime(lien.createdAt)}">Désactiver</button>
									</form>
								{:else}
									<span class="none">Aucune action</span>
								{/if}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</section>

<style>
	.links {
		margin: 1.25rem 0;
		padding: 0.75rem 1rem 1rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-button);
		background: var(--color-surface);
		overflow-wrap: break-word;
	}

	h2 {
		margin: 0 0 0.4rem;
		font-size: 1.15rem;
	}

	h3 {
		margin: 0 0 0.4rem;
		font-size: 1rem;
	}

	.hint,
	.hint-inline {
		color: var(--color-ink-soft);
		font-size: 0.95rem;
	}

	.hint {
		margin: 0 0 0.6rem;
	}

	.create {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: 0.75rem 1rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
	}

	label {
		font-weight: 600;
	}

	input {
		min-height: 44px;
		padding: 0.4rem 0.7rem;
		border: 1px solid var(--color-muted-border);
		border-radius: 8px;
		font-size: 1rem;
		max-width: 100%;
	}

	.created {
		margin: 1rem 0;
		padding: 0.75rem 1rem;
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		background: var(--color-tint);
		display: grid;
		gap: 0.4rem;
	}

	.created input {
		width: 100%;
	}

	.copy:empty {
		display: none;
	}

	.status {
		min-height: 1.4em;
		margin: 0.5rem 0 0;
		font-weight: 600;
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 8px;
		padding: 0.6rem 0.9rem;
		margin: 0.5rem 0 0;
	}

	.empty {
		color: var(--color-ink-soft);
	}

	.table-scroll {
		overflow-x: auto;
		max-width: 100%;
		margin-top: 0.75rem;
	}

	table {
		width: 100%;
		border-collapse: collapse;
	}

	caption {
		text-align: left;
		font-weight: 700;
		padding: 0 0 0.4rem;
	}

	th,
	td {
		text-align: left;
		padding: 0.4rem 0.5rem;
		border-top: 1px solid var(--color-border);
		vertical-align: middle;
	}

	thead th {
		border-top: none;
		font-size: 0.9rem;
	}

	.none {
		color: var(--color-ink-soft);
	}

	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 48px;
		padding: 0.4rem 1rem;
		border: 2px solid var(--color-accent);
		border-radius: 10px;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		font-weight: 600;
		cursor: pointer;
	}

	button.secondary {
		background: transparent;
		color: var(--color-accent-dark);
	}
</style>
