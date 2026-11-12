<script lang="ts">
	import { describeRoleEntry } from "$lib/journalRole";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let memberNameById = $derived(new Map(data.memberNames.map((m) => [m.userId, m.name])));
	function memberLabel(userId: string): string {
		return memberNameById.get(userId) ?? userId;
	}
	/** Nom d'un membre pour une phrase du journal : jamais un identifiant brut. */
	function personInSentence(userId: unknown): string {
		return typeof userId === "string" ? (memberNameById.get(userId) ?? "un ancien membre") : "un membre";
	}

	const MOTIF_LABELS: Record<string, string> = {
		INSULTE: "Propos insultants",
		HORS_SUJET: "Hors sujet",
		INFO_FAUSSE: "Information fausse",
		DONNEES_PERSO: "Données personnelles",
		AUTRE: "Autre",
	};

	const ACTION_LABELS: Record<string, string> = {
		MASQUE: "Masqué",
		RETABLI: "Rétabli",
		IGNORE: "Ignoré",
	};

	const NIVEAU_LABELS: Record<string, string> = {
		AVERTISSEMENT: "Avertissement",
		RESTRICTION: "Restriction (ce sujet)",
		SUSPENSION: "Suspension (tout le groupe)",
		EXCLUSION: "Exclusion définitive",
	};

	const JOURNAL_TYPE_LABELS: Record<string, string> = {
		SIGNALEMENT_TRAITE: "Signalement traité",
		SANCTION_APPLIQUEE: "Sanction appliquée",
		CONTESTATION_EXAMINEE: "Contestation examinée",
		IDENTITE_REVELEE: "Identité révélée",
		PARAMETRE_MODIFIE: "Paramètre du groupe modifié",
		ANNONCE_RETIREE_SYSTEME: "Annonce retirée automatiquement",
		ANNONCE_URGENTE_PUBLIEE: "Annonce urgente publiée",
		EVENEMENT_REPONSE_RETIREE: "Réponse à un événement retirée",
		LIEN_PUBLIC_CREE: "Lien public créé",
		LIEN_PUBLIC_DESACTIVE: "Lien public désactivé",
		LIEN_PUBLIC_EXPIRE: "Lien public expiré",
		INVITATION_EXTERIEURE_ENVOYEE: "Invitation extérieure envoyée",
		INVITATION_EXTERIEURE_REVOQUEE: "Invitation extérieure révoquée",
		ADMINISTRATEUR_DESIGNE_AUTO: "Administrateur désigné automatiquement",
		ROLE_MODIFIE: "Rôle modifié",
	};

	function formatDateTime(iso: string): string {
		return new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
	}

	const CONTENT_TYPE_LABELS: Record<string, string> = {
		ARGUMENT: "l'Argument",
		QUESTION: "la Question",
		PROBLEME: "le Problème",
		CHOIX: "le Choix",
	};

	/** Décrit le contenu d'un signalement pour contextualiser chaque bouton de la carte (pas de lien direct vers le contenu dans cette tranche, voir generator-state.md). */
	function contentDescriptor(contentType: string, contentId: string): string {
		return `${CONTENT_TYPE_LABELS[contentType] ?? contentType} ${contentId}`;
	}

	/**
	 * Formate `resumeJson` en une phrase lisible plutôt que de le sérialiser
	 * brut (un lecteur d'écran épelle sinon toute la ponctuation JSON). Chaque
	 * forme possible vient directement de `moderationService.ts`/`groupService.ts`
	 * (voir les appels à `addJournalEntry`), adaptée selon `entry.type`.
	 */
	function formatResume(entry: { type: string; resumeJson: unknown; authorUserId: string }): string {
		const r = (entry.resumeJson ?? {}) as Record<string, unknown>;
		const contentType = typeof r.contentType === "string" ? r.contentType : undefined;
		const contentId = typeof r.contentId === "string" ? r.contentId : "";
		const content = contentType ? contentDescriptor(contentType, contentId) : contentId;

		switch (entry.type) {
			case "SIGNALEMENT_TRAITE":
				if (r.automatic) {
					return `Masquage automatique de ${content} après ${String(r.count ?? "?")} signalement(s) distincts (seuil : ${String(r.seuil ?? "?")}).`;
				}
				return (
					`Signalement sur ${content} traité — action : ${ACTION_LABELS[String(r.action)] ?? String(r.action)}` +
					(r.motif ? `, motif : ${String(r.motif)}` : "") +
					"."
				);
			case "SANCTION_APPLIQUEE": {
				const niveau = NIVEAU_LABELS[String(r.niveau)] ?? String(r.niveau);
				const duree = r.dureeJours ? ` (${String(r.dureeJours)} jour${r.dureeJours === 1 ? "" : "s"})` : "";
				return `Sanction ${niveau}${duree} appliquée à ${memberLabel(String(r.targetUserId))}, motif : ${String(r.motif ?? "—")}.`;
			}
			case "CONTESTATION_EXAMINEE": {
				const decisionLabel = String(r.decision).toLowerCase();
				const sameAdmin = r.sameAdminAsApplied ? " (même administrateur que celui ayant appliqué la sanction)" : "";
				return `Contestation ${decisionLabel}${sameAdmin} — réponse : ${String(r.reponse ?? "—")}.`;
			}
			case "IDENTITE_REVELEE":
				return `Identité révélée pour le signalement sur ${content}.`;
			case "PARAMETRE_MODIFIE":
				return `Paramètre « ${String(r.parametre)} » modifié : ${String(r.avant ?? "—")} → ${String(r.apres ?? "—")}.`;
			case "ANNONCE_RETIREE_SYSTEME":
				return `L'annonce « ${String(r.titre ?? "")} » a été retirée automatiquement : son auteur n'avait plus le droit de la publier à l'heure prévue.`;
			case "ANNONCE_URGENTE_PUBLIEE":
				return `Annonce urgente « ${String(r.titre ?? "")} » ${r.programmee ? "programmée" : "publiée"} : elle est envoyée à tous les membres, même à ceux qui ont réduit leurs notifications.`;
			case "EVENEMENT_REPONSE_RETIREE":
				return `Réponse retirée de l'événement « ${String(r.titre ?? "")} » : ${String(r.nom ?? "un membre")} (${r.etat === "EN_ATTENTE" ? "liste d'attente" : "inscription"}).`;
			case "LIEN_PUBLIC_CREE":
				return `Lien public en lecture seule créé pour ${r.cible === "ANNONCE" ? "une annonce" : "un événement"}${r.expiresAt ? ` (expire le ${formatDateTime(String(r.expiresAt))})` : " (sans date d'expiration)"}.`;
			case "LIEN_PUBLIC_DESACTIVE":
				return `Lien public désactivé (${r.cible === "ANNONCE" ? "annonce" : "événement"}).`;
			case "LIEN_PUBLIC_EXPIRE":
				return `Lien public arrivé à expiration (${r.cible === "ANNONCE" ? "annonce" : "événement"}).`;
			case "INVITATION_EXTERIEURE_ENVOYEE":
				return `Invitation envoyée à une personne extérieure (${r.cible === "SONDAGE" ? "sondage" : "événement"}).`;
			case "INVITATION_EXTERIEURE_REVOQUEE":
				return `Invitation à une personne extérieure révoquée (${r.cible === "SONDAGE" ? "sondage" : "événement"}).`;
			case "ROLE_MODIFIE":
				return describeRoleEntry(personInSentence(entry.authorUserId), personInSentence(r.userId), r);
			case "ADMINISTRATEUR_DESIGNE_AUTO":
				return "Le dernier administrateur a supprimé son compte : un membre actif a été désigné administrateur automatiquement.";
			default:
				// Valeur inconnue (journal plus récent que ce client) : jamais le JSON brut, qui pourrait contenir des identifiants.
				return "Action enregistrée dans le journal.";
		}
	}

	const actionFormError = $derived(form && "error" in form && form.error ? form.error : null);
	const actionFormContext = $derived(form && "context" in form ? form.context : null);
</script>

<svelte:head>
	<title>Centre de modération — {data.groupName} — Laccord</title>
</svelte:head>

<h1>Centre de modération</h1>
<p class="lead">Groupe : <strong>{data.groupName}</strong></p>

{#if !data.isAdminOrModo}
	<p class="field-error" role="status">
		Le centre de modération est réservé aux administrateurs et modérateurs actifs de ce groupe.
	</p>
{:else}
	<nav class="jump-nav" aria-label="Sections du centre de modération">
		<a href="#h-signalements">Signalements</a>
		<a href="#h-sanctions">Sanctions</a>
		<a href="#h-journal">Journal</a>
	</nav>

	{#if actionFormError}
		<p class="field-error" role="alert">{actionFormError}{actionFormContext ? ` (${actionFormContext})` : ""}</p>
	{/if}

	<section aria-labelledby="h-signalements">
		<h2 id="h-signalements" tabindex="-1">Signalements ({data.signalements.length})</h2>
		{#if data.signalements.length === 0}
			<p class="empty">Aucun signalement pour l'instant.</p>
		{:else}
			<ul class="card-list">
				{#each data.signalements as signalement (signalement.id)}
					<li class="card">
						<p class="status-badge" class:pending={signalement.statut === "EN_ATTENTE"}>
							{signalement.statut === "EN_ATTENTE" ? "En attente" : `Traité — ${ACTION_LABELS[signalement.actionPrise ?? ""] ?? signalement.actionPrise}`}
						</p>
						<p>
							{signalement.contentType === "ARGUMENT" ? "Argument" : signalement.contentType}
							<code>{signalement.contentId}</code>
						</p>
						<p class="hint">
							Signalé par {memberLabel(signalement.reporterUserId)} le {formatDateTime(signalement.createdAt)} ·
							motif : {MOTIF_LABELS[signalement.motif] ?? signalement.motif}
						</p>
						{#if signalement.commentaire}<p class="hint">Commentaire : {signalement.commentaire}</p>{/if}

						{#if signalement.identiteReveleeAt}
							<p class="revealed" role="status">Identité déjà révélée pour ce signalement (journalisé).</p>
						{:else if form && "revealed" in form && form.revealed?.signalementId === signalement.id}
							<p class="revealed" role="status">Identité révélée : <strong>{form.revealed.authorName}</strong> (action journalisée).</p>
						{/if}

						{#if signalement.statut === "EN_ATTENTE"}
							<div class="action-row">
								<form method="post" action="?/traiterSignalement" class="inline-form">
									<input type="hidden" name="signalementId" value={signalement.id} />
									<input type="hidden" name="action" value="MASQUE" />
									<label for="motif-masque-{signalement.id}">Motif du masquage <span class="optional-hint">(facultatif)</span></label>
									<input id="motif-masque-{signalement.id}" name="motif" type="text" />
									<button type="submit" aria-label="Masquer {contentDescriptor(signalement.contentType, signalement.contentId)}">Masquer</button>
								</form>
								<form method="post" action="?/traiterSignalement" class="inline-form">
									<input type="hidden" name="signalementId" value={signalement.id} />
									<input type="hidden" name="action" value="RETABLI" />
									<button type="submit" class="secondary" aria-label="Rétablir {contentDescriptor(signalement.contentType, signalement.contentId)}">Rétablir</button>
								</form>
								<form method="post" action="?/traiterSignalement" class="inline-form">
									<input type="hidden" name="signalementId" value={signalement.id} />
									<input type="hidden" name="action" value="IGNORE" />
									<button type="submit" class="secondary" aria-label="Ignorer le signalement sur {contentDescriptor(signalement.contentType, signalement.contentId)}">Ignorer ce signalement</button>
								</form>
								{#if data.isAdmin}
									<form method="post" action="?/revelerIdentite" class="inline-form">
										<input type="hidden" name="signalementId" value={signalement.id} />
										<button type="submit" class="secondary" aria-label="Révéler l'identité réelle de l'auteur de {contentDescriptor(signalement.contentType, signalement.contentId)}">Révéler l'identité réelle</button>
									</form>
								{/if}
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section aria-labelledby="h-sanctions">
		<h2 id="h-sanctions" tabindex="-1">Sanctions</h2>

		{#if form && "sanctionApplied" in form}
			<p class="confirmation" role="status">Sanction appliquée.</p>
		{/if}

		<form method="post" action="?/appliquerSanction" class="stacked-form">
			<h3>Appliquer une sanction</h3>
			<label for="targetUserId">Membre ciblé <span class="required-hint">(obligatoire)</span></label>
			<select id="targetUserId" name="targetUserId" required>
				<option value="">— Choisir un membre —</option>
				{#each data.memberNames as member (member.userId)}
					<option value={member.userId}>{member.name ?? member.userId}</option>
				{/each}
			</select>

			<label for="niveau">Niveau <span class="required-hint">(obligatoire)</span></label>
			<select id="niveau" name="niveau" required>
				<option value="AVERTISSEMENT">Avertissement</option>
				<option value="RESTRICTION">Restriction (ce sujet, 7 jours par ex.)</option>
				{#if data.isAdmin}
					<option value="SUSPENSION">Suspension (tout le groupe — réservé à un administrateur)</option>
					<option value="EXCLUSION">Exclusion définitive — réservé à un administrateur</option>
				{/if}
			</select>

			<label for="motif-sanction">Motif <span class="required-hint">(obligatoire)</span></label>
			<textarea id="motif-sanction" name="motif" rows="2" required></textarea>

			<label for="dureeJours">Durée en jours <span class="optional-hint">(obligatoire pour Restriction/Suspension — 1, 7 ou 30 pour une Suspension)</span></label>
			<input id="dureeJours" name="dureeJours" type="number" min="1" />

			<label for="sujetId">Identifiant du sujet <span class="optional-hint">(obligatoire pour une Restriction, portée à ce seul sujet)</span></label>
			<input id="sujetId" name="sujetId" type="text" />

			<button type="submit">Appliquer la sanction</button>
		</form>

		<h3>Sanctions appliquées dans ce groupe ({data.sanctions.length})</h3>
		{#if data.sanctions.length === 0}
			<p class="empty">Aucune sanction appliquée pour l'instant.</p>
		{:else}
			<ul class="card-list">
				{#each data.sanctions as sanction (sanction.id)}
					<li class="card">
						<p class="niveau">{NIVEAU_LABELS[sanction.niveau] ?? sanction.niveau} — {memberLabel(sanction.userId)}</p>
						<p>Motif : {sanction.motif}</p>
						{#if sanction.dureeJours}<p class="hint">Durée : {sanction.dureeJours} jour{sanction.dureeJours === 1 ? "" : "s"}</p>{/if}
						<p class="hint">
							Appliquée par {memberLabel(sanction.appliedByUserId)} le {formatDateTime(sanction.createdAt)}
						</p>

						{#if sanction.contestationStatut === "EN_ATTENTE"}
							{#if form && "contestationExamined" in form && form.contestationExamined === sanction.id}
								<p class="confirmation" role="status">Contestation examinée.</p>
							{:else}
								<form method="post" action="?/examinerContestation" class="stacked-form">
									<input type="hidden" name="sanctionId" value={sanction.id} />
									<p class="hint">Contestation : {sanction.contestationCommentaire}</p>
									<label for="decision-{sanction.id}">Décision <span class="required-hint">(obligatoire)</span></label>
									<select id="decision-{sanction.id}" name="decision" required>
										<option value="MAINTENUE">Maintenue</option>
										<option value="REDUITE">Réduite (nouvelle durée inférieure)</option>
										<option value="ANNULEE">Annulée</option>
									</select>
									<label for="nouvelleDuree-{sanction.id}"
										>Nouvelle durée en jours <span class="optional-hint">(si réduite, inférieure à {sanction.dureeJours ?? "la durée initiale"})</span></label
									>
									<input id="nouvelleDuree-{sanction.id}" name="nouvelleDureeJours" type="number" min="1" />
									<label for="reponse-{sanction.id}">Réponse motivée <span class="required-hint">(obligatoire)</span></label>
									<textarea id="reponse-{sanction.id}" name="reponse" rows="2" required></textarea>
									<button type="submit">Examiner la contestation</button>
								</form>
							{/if}
						{:else}
							<p class="status-badge">
								{sanction.contestationStatut === "AUCUNE" ? "Non contestée" : `Contestation ${sanction.contestationStatut.toLowerCase()}`}
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>

	<section aria-labelledby="h-journal">
		<h2 id="h-journal" tabindex="-1">Journal de modération ({data.journal.length})</h2>
		{#if data.journal.length === 0}
			<p class="empty">Aucune action de modération enregistrée pour l'instant.</p>
		{:else}
			<table>
				<caption class="sr-only">Journal de modération : type d'action, auteur, date, détail</caption>
				<thead>
					<tr>
						<th scope="col">Action</th>
						<th scope="col">Auteur</th>
						<th scope="col">Date</th>
						<th scope="col">Détail</th>
					</tr>
				</thead>
				<tbody>
					{#each data.journal as entry (entry.id)}
						<tr>
							<td>{JOURNAL_TYPE_LABELS[entry.type] ?? entry.type}</td>
							<td>{memberLabel(entry.authorUserId)}</td>
							<td>{formatDateTime(entry.createdAt)}</td>
							<td class="resume">{formatResume(entry)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		{/if}
	</section>

	<p><a class="standalone-link" href="/groupes/{data.groupId}/projets">Revenir au groupe</a></p>
{/if}

<style>
	.lead {
		color: var(--color-ink-soft);
	}

	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.6rem 0.9rem;
		max-width: 42em;
	}

	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
		max-width: 42em;
	}

	.revealed {
		color: var(--color-accent-dark);
		background: var(--color-warning-bg);
		border: 1px solid var(--color-warning-border);
		border-radius: 6px;
		padding: 0.4rem 0.7rem;
		max-width: 42em;
	}

	.jump-nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		margin: 0.75rem 0 1.5rem;
	}

	.jump-nav a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
	}

	.empty {
		color: var(--color-ink-soft);
		border: 1px dashed var(--color-border);
		border-radius: 8px;
		padding: 1.25rem;
	}

	section {
		margin-top: 2rem;
		padding-top: 1rem;
		border-top: 1px solid var(--color-border);
	}

	h3 {
		font-size: 1rem;
		margin-top: 1.5rem;
	}

	.card-list {
		list-style: none;
		padding: 0;
		margin: 0.75rem 0;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
	}

	.card {
		border: 1px solid var(--color-border);
		border-radius: 10px;
		background: var(--color-surface);
		padding: 1rem;
	}

	.hint {
		color: var(--color-ink-soft);
		font-size: 0.9rem;
	}

	.niveau {
		font-weight: 700;
		margin: 0 0 0.3rem;
	}

	.status-badge {
		display: inline-block;
		margin: 0.3rem 0;
		padding: 0.15rem 0.5rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		font-size: 0.8rem;
	}

	.status-badge.pending {
		border-color: var(--color-warning-border);
		color: var(--color-warning-border);
		font-weight: 600;
	}

	.action-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		margin-top: 0.6rem;
		align-items: center;
	}

	.inline-form {
		display: inline-flex;
		gap: 0.4rem;
		align-items: center;
	}

	.stacked-form {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		max-width: 32em;
		margin: 0.75rem 0;
	}

	label {
		font-weight: 600;
	}

	.required-hint,
	.optional-hint {
		font-weight: 400;
		color: var(--color-ink-soft);
		font-size: 0.85em;
	}

	select,
	input,
	textarea {
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--color-border);
		border-radius: 6px;
		font-size: 0.95rem;
		font-family: inherit;
		background: var(--color-surface);
	}

	button {
		padding: 0.45rem 0.8rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}

	button:hover {
		background: var(--color-accent-dark);
	}

	button.secondary {
		background: var(--color-surface);
		color: var(--color-ink);
		border: 1px solid var(--color-accent);
	}

	button.secondary:hover {
		background: var(--color-paper);
	}

	table {
		width: 100%;
		border-collapse: collapse;
		margin-top: 0.75rem;
	}

	th,
	td {
		text-align: left;
		padding: 0.5rem 0.5rem;
		border-bottom: 1px solid var(--color-border);
		vertical-align: top;
	}

	.resume {
		font-size: 0.8rem;
		word-break: break-word;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>
