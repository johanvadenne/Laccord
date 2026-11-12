<script lang="ts">
	import { enhance } from "$app/forms";
	import type { InvitationSummaryDto } from "@laccord/api/contract";
	import { formatDateTime } from "$lib/announcements";
	import { keepFocus } from "$lib/keepFocus";
	import { canActOnInvitation, EXTERNAL_LABEL, INVITATION_STATUS_LABELS, invitationAnswerText, MAIL_STATE_LABELS } from "$lib/externalAccess";

	// Invitations personnelles de personnes SANS compte : formulaire (adresse obligatoire, nom facultatif) et tableau accessible
	// (en-têtes de colonnes et de lignes, statuts en texte, actions étiquetées par la personne concernée). Les réponses portent la
	// mention « Invité extérieur ». Fonctionne sans JavaScript.
	let {
		invitations,
		options = [],
		now,
		message = null,
		error = null,
		email = "",
		nom = "",
		subject,
	}: {
		invitations: InvitationSummaryDto[];
		/** Sondage : ses options, pour dire les choix d'une réponse nominative. */
		options?: Array<{ id: string; label: string | null; startsAt: string | null; endsAt: string | null }>;
		now: Date;
		message?: string | null;
		error?: string | null;
		/** Saisie conservée après une erreur. */
		email?: string;
		nom?: string;
		/** « à cet événement » / « à ce sondage ». */
		subject: string;
	} = $props();
</script>

<section class="invites" aria-labelledby="h-invites">
	<h2 id="h-invites">Inviter une personne sans compte</h2>
	<p class="hint">
		Elle reçoit un e-mail avec un lien personnel : elle répond {subject} sans créer de compte et peut modifier sa réponse avec le même lien.
		L'e-mail dit qui invite, à quoi servent ses données et comment les supprimer. Une adresse reçoit une seule invitation par élément : une
		nouvelle invitation remplace l'ancienne.
	</p>

	<form method="post" action="?/inviter" use:enhance={keepFocus} novalidate>
		<div class="fields">
			<div class="field">
				<label for="invite-email">Adresse e-mail <span class="required">(obligatoire)</span></label>
				<input id="invite-email" name="email" type="email" inputmode="email" autocomplete="off" maxlength="254" required value={email} aria-describedby={error ? "invite-erreur" : undefined} aria-invalid={error ? "true" : undefined} />
			</div>
			<div class="field">
				<label for="invite-nom">Nom <span class="optional">(facultatif)</span></label>
				<input id="invite-nom" name="nom" type="text" autocomplete="off" maxlength="80" value={nom} />
			</div>
		</div>
		<button type="submit">Envoyer l'invitation</button>
	</form>

	<p class="status" role="status">{message ?? ""}</p>
	{#if error}<p class="field-error" id="invite-erreur" role="alert">{error}</p>{/if}

	{#if invitations.length === 0}
		<p class="empty">Aucune personne invitée pour le moment.</p>
	{:else}
		<!-- svelte-ignore a11y_no_noninteractive_tabindex : zone défilante focalisable pour le clavier (WCAG 2.1.1) -->
		<div class="table-scroll" role="region" aria-label="Tableau des personnes invitées" tabindex="0">
			<table>
				<caption>Personnes invitées ({invitations.length})</caption>
				<thead>
					<tr>
						<th scope="col">Personne</th>
						<th scope="col">Statut</th>
						<th scope="col">Réponse</th>
						<th scope="col">Actions</th>
					</tr>
				</thead>
				<tbody>
					{#each invitations as inv (inv.id)}
						{@const who = inv.email ?? "cette personne"}
						<tr>
							<th scope="row">
								<span class="who">{inv.email ?? "Adresse effacée"}</span>
								{#if inv.nom}<span class="name">{inv.nom}</span>{/if}
								<span class="tag">{EXTERNAL_LABEL}</span>
							</th>
							<td>
								<span class="state">{INVITATION_STATUS_LABELS[inv.statut]}</span>
								{#if inv.statut === "ACTIVE"}<span class="sub">{MAIL_STATE_LABELS[inv.envoi]}</span>{/if}
								<span class="sub">Invité le {formatDateTime(inv.createdAt)}</span>
							</td>
							<td>{invitationAnswerText(inv, options, now)}</td>
							<td>
								{#if canActOnInvitation(inv)}
									<div class="row-actions">
										<form method="post" action="?/renvoyer" use:enhance={keepFocus}>
											<input type="hidden" name="invitationId" value={inv.id} />
											<button type="submit" class="secondary" aria-label="Renvoyer l'invitation à {who}">Renvoyer</button>
										</form>
										<form method="post" action="?/revoquer" use:enhance={keepFocus}>
											<input type="hidden" name="invitationId" value={inv.id} />
											<button type="submit" class="secondary danger" aria-label="Révoquer l'invitation de {who}">Révoquer</button>
										</form>
									</div>
								{:else}
									<span class="sub">Aucune action</span>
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
	.invites {
		margin: 1.25rem 0;
		padding: 0.75rem 1rem 1rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
		overflow-wrap: break-word;
	}

	h2 {
		margin: 0 0 0.4rem;
		font-size: 1.15rem;
	}

	.hint {
		margin: 0 0 0.75rem;
		color: var(--color-ink-soft);
		font-size: 0.95rem;
	}

	.fields {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1rem;
		margin-bottom: 0.75rem;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		flex: 1 1 14rem;
		min-width: 0;
	}

	label {
		font-weight: 600;
	}

	.required,
	.optional {
		font-weight: 400;
		font-size: 0.9em;
		color: var(--color-ink-soft);
	}

	input[type="email"],
	input[type="text"] {
		min-height: 44px;
		padding: 0.4rem 0.7rem;
		border: 1px solid var(--color-muted-border);
		border-radius: 8px;
		font-size: 1rem;
		max-width: 100%;
	}

	input[aria-invalid="true"] {
		border-color: var(--color-error);
		border-width: 2px;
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
		padding: 0.5rem;
		border-top: 1px solid var(--color-border);
		vertical-align: top;
	}

	thead th {
		border-top: none;
		font-size: 0.9rem;
	}

	th[scope="row"] {
		font-weight: 600;
		min-width: 0;
	}

	.who,
	.name,
	.sub,
	.state {
		display: block;
	}

	.name,
	.sub {
		font-weight: 400;
		color: var(--color-ink-soft);
		font-size: 0.9rem;
	}

	.state {
		font-weight: 600;
	}

	.tag {
		display: inline-flex;
		margin-top: 0.25rem;
		border: 1.5px solid var(--color-ink-soft);
		border-radius: 6px;
		padding: 0.05rem 0.45rem;
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--color-ink);
		background: var(--color-paper);
	}

	.row-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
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

	button.secondary.danger {
		border-color: var(--color-error);
		color: var(--color-error);
	}
</style>
