<script lang="ts">
	import { enhance } from "$app/forms";
	import type { SubmitFunction } from "@sveltejs/kit";
	import FormErrorFocus from "$lib/components/FormErrorFocus.svelte";
	import HelpButton from "$lib/components/HelpButton.svelte";
	import PageHead from "$lib/components/PageHead.svelte";
	import SettingsLink from "$lib/components/SettingsLink.svelte";
	import SettingsRows from "$lib/components/SettingsRows.svelte";
	import SettingsSection from "$lib/components/SettingsSection.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	type Section = "anonymat" | "noms" | "moderation" | "annonces" | "sondages";
	type Feedback = { section?: Section; field?: string; error?: string; values?: Record<string, string> };
	const fb = $derived((form ?? null) as (Feedback & Record<string, unknown>) | null);

	const ANONYMAT: Record<string, string> = { NOMINATIF: "Nominatif", MIXTE: "Mixte", ANONYME: "Anonyme" };
	const days = (n: number) => `${n} jour${n > 1 ? "s" : ""}`;

	const opened = (s: Section) => fb?.section === s;
	const errorIn = (s: Section) => (fb?.section === s && fb.error ? fb.error : null);
	const invalid = (s: Section, field: string) => (fb?.section === s && fb.field === field ? "true" : undefined);
	/** Saisie rendue par le serveur après une erreur ; sinon la valeur enregistrée. */
	const typed = (s: Section, field: string, saved: string | number) => (fb?.section === s && fb.values && field in fb.values ? (fb.values[field] ?? "") : String(saved));

	const nomsMessage = $derived(
		fb && "nomsExigesUpdated" in fb
			? fb.nomsExigesUpdated
				? "Le nom et le prénom sont exigés. Les noms choisis sont effacés."
				: "Chaque membre peut de nouveau choisir son nom."
			: null,
	);
	const okMessage = (s: Section): string | null => {
		if (!fb || fb.section !== s || fb.error) return null;
		if (s === "anonymat") return "Mode d'anonymat enregistré.";
		if (s === "noms") return nomsMessage;
		if (s === "moderation") return "Seuil de masquage enregistré.";
		if (s === "annonces") return "Réglages des annonces enregistrés.";
		return "Réglages des sondages enregistrés.";
	};

	const guard = createSubmitGuard();
	const keepInputs: SubmitFunction = () => async ({ update }) => {
		await update({ reset: false });
	};
</script>

<svelte:head>
	<title>{data.isAdmin ? "Paramètres" : "Mes réglages"} · {data.groupName} · Laccord</title>
</svelte:head>

<FormErrorFocus form={fb} />

<PageHead backHref="/groupes/{data.groupId}" backLabel="Retour au groupe" title={data.isAdmin ? "Paramètres du groupe" : "Mes réglages dans ce groupe"} />
<p class="ctx" data-ugc>{data.groupName}</p>

{#if !data.isMember}
	<StatusMessage tone="error" message="Vous ne faites pas partie de ce groupe." />
	<p><a class="standalone-link" href="/groupes">Revenir à mes groupes</a></p>
{:else}
	{#if data.transferred}
		<StatusMessage tone="success" focusable message="L'administration a été transférée. Vous êtes maintenant modérateur de ce groupe." />
	{/if}
	{#if fb?.error && !fb.section}
		<StatusMessage tone="error" message={fb.error} nonce={form} />
	{/if}

	<SettingsRows label="Mes réglages">
		<SettingsLink href="/parametres/notifications#groupe-{data.groupId}" title="Mes notifications" />
		<SettingsLink href="/groupes/{data.groupId}/mes-sanctions" title="Mes sanctions" />
		{#if !data.isAdmin && data.isAdminOrModo}
			<SettingsLink href="/groupes/{data.groupId}/moderation" title="Modération et sanctions" />
		{/if}
	</SettingsRows>

	{#if data.isAdmin && data.group}
		{@const group = data.group}
		<SettingsRows label="Réglages du groupe">
			<SettingsSection id="anonymat" title="Anonymat" value={ANONYMAT[group.anonymatMode ?? "NOMINATIF"]} open={opened("anonymat")}>
				<form method="post" action="?/updateAnonymatMode" class="add-form" novalidate use:enhance={guard.wrap(keepInputs)}>
					<StatusMessage tone="success" focusable message={okMessage("anonymat")} nonce={form} />
					<StatusMessage tone="error" message={errorIn("anonymat")} nonce={form} id="err-anonymat" />
					<div class="field">
						<span class="line">
							<label class="lbl" for="mode">Mode d'anonymat</label>
							<HelpButton id="aide-anonymat" subject="le mode d'anonymat" text="Le mode s'applique à tout nouveau sujet. Un administrateur peut le changer pour un sujet tant que son débat n'est pas ouvert." />
						</span>
						<select id="mode" name="mode" aria-invalid={invalid("anonymat", "mode")} aria-describedby={errorIn("anonymat") ? "err-anonymat" : undefined}>
							<option value="NOMINATIF" selected={group.anonymatMode === "NOMINATIF" || !group.anonymatMode}>Nominatif : le nom de l'auteur est affiché</option>
							<option value="MIXTE" selected={group.anonymatMode === "MIXTE"}>Mixte : chaque auteur choisit</option>
							<option value="ANONYME" selected={group.anonymatMode === "ANONYME"}>Anonyme : « Membre N »</option>
						</select>
					</div>
					<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Enregistrer l'anonymat</button>
				</form>
			</SettingsSection>

			<SettingsSection id="noms" title="Noms des membres" value={group.nomPrenomExiges === true ? "Nom et prénom" : "Libres"} open={opened("noms")}>
				<form method="post" action="?/updateNomsExiges" class="add-form" novalidate use:enhance={guard.wrap(keepInputs)}>
					<StatusMessage tone="success" focusable message={okMessage("noms")} nonce={form} />
					<StatusMessage tone="error" message={errorIn("noms")} nonce={form} id="err-noms" />
					<div class="check-line">
						<label class="choice">
							<input type="checkbox" name="nomPrenomExiges" checked={group.nomPrenomExiges === true} />
							<span>Exiger le nom et le prénom</span>
						</label>
						<HelpButton id="aide-noms" subject="les noms des membres" text="Par défaut, chacun choisit son nom dans le groupe, surnom compris. Exiger le nom et le prénom efface les surnoms : le nom principal du compte s'affiche." />
					</div>
					<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Enregistrer les noms</button>
				</form>
			</SettingsSection>

			<SettingsSection id="moderation" title="Modération et sanctions" value="Seuil {group.seuilMasquageAuto ?? 3}" open={opened("moderation")}>
				<form method="post" action="?/updateSeuilMasquageAuto" class="add-form" novalidate use:enhance={guard.wrap(keepInputs)}>
					<StatusMessage tone="success" focusable message={okMessage("moderation")} nonce={form} />
					<StatusMessage tone="error" message={errorIn("moderation")} nonce={form} id="err-moderation" />
					<div class="field">
						<span class="line">
							<label class="lbl" for="seuil">Seuil de masquage</label>
							<HelpButton id="aide-seuil" subject="le seuil de masquage" text="Nombre de signalements distincts qui masque un contenu en attendant une décision." />
						</span>
						<input id="seuil" name="seuil" type="number" inputmode="numeric" min="1" max="50" autocomplete="off" value={typed("moderation", "seuil", group.seuilMasquageAuto ?? 3)} aria-invalid={invalid("moderation", "seuil")} aria-describedby={errorIn("moderation") ? "err-moderation" : undefined} />
					</div>
					<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Enregistrer le seuil</button>
				</form>
				<a class="standalone-link" href="/groupes/{data.groupId}/moderation">Ouvrir la modération</a>
			</SettingsSection>

			{#if data.annonces}
				{@const annonces = data.annonces}
				<SettingsSection id="annonces" title="Annonces" value={days(annonces.dureeParDefautJours)} open={opened("annonces")}>
					<form method="post" action="?/updateAnnonces" class="add-form" novalidate use:enhance={guard.wrap(keepInputs)}>
						<StatusMessage tone="success" focusable message={okMessage("annonces")} nonce={form} />
						<StatusMessage tone="error" message={errorIn("annonces")} nonce={form} id="err-annonces" />
						<label class="choice">
							<input type="checkbox" name="moderateursPeuventPublierUrgent" checked={annonces.moderateursPeuventPublierUrgent} />
							<span>Les modérateurs peuvent publier une annonce urgente</span>
						</label>
						<fieldset>
							<legend>Confirmation de lecture proposée</legend>
							<label class="choice"><input type="checkbox" name="lectureInformation" checked={annonces.confirmationLectureParDefaut.INFORMATION} /><span>Information</span></label>
							<label class="choice"><input type="checkbox" name="lectureImportant" checked={annonces.confirmationLectureParDefaut.IMPORTANT} /><span>Important</span></label>
							<label class="choice"><input type="checkbox" name="lectureUrgent" checked={annonces.confirmationLectureParDefaut.URGENT} /><span>Urgent</span></label>
						</fieldset>
						<div class="field">
							<label class="lbl" for="duree">Durée par défaut (jours)</label>
							<input id="duree" name="dureeParDefautJours" type="number" inputmode="numeric" min="1" max="365" step="1" autocomplete="off" value={typed("annonces", "dureeParDefautJours", annonces.dureeParDefautJours)} aria-invalid={invalid("annonces", "dureeParDefautJours")} aria-describedby={errorIn("annonces") ? "err-annonces" : undefined} />
						</div>
						<p class="hint">Annonces urgentes sur 30 jours : {annonces.urgentesSur30Jours ?? 0}</p>
						<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Enregistrer les annonces</button>
					</form>
				</SettingsSection>
			{/if}

			{#if data.sondages}
				{@const sondages = data.sondages}
				<SettingsSection id="sondages" title="Sondages" value={days(sondages.dureeParDefautJours)} open={opened("sondages")}>
					<form method="post" action="?/updateSondages" class="add-form" novalidate use:enhance={guard.wrap(keepInputs)}>
						<StatusMessage tone="success" focusable message={okMessage("sondages")} nonce={form} />
						<StatusMessage tone="error" message={errorIn("sondages")} nonce={form} id="err-sondages" />
						<div class="field">
							<label class="lbl" for="sondage-duree">Durée par défaut (jours)</label>
							<input id="sondage-duree" name="dureeParDefautJours" type="number" inputmode="numeric" min="1" max="90" step="1" autocomplete="off" value={typed("sondages", "dureeParDefautJours", sondages.dureeParDefautJours)} aria-invalid={invalid("sondages", "dureeParDefautJours")} aria-describedby={errorIn("sondages") ? "err-sondages" : undefined} />
						</div>
						<div class="field">
							<span class="line">
								<label class="lbl" for="sondage-seuil">Seuil de débat (%)</label>
								<HelpButton id="aide-debat" subject="le seuil de débat" text="Quand un sondage est terminé et qu'aucune réponse ne dépasse ce pourcentage, l'administrateur peut en faire un sujet de débat." />
							</span>
							<input id="sondage-seuil" name="seuilDebatPct" type="number" inputmode="numeric" min="50" max="99" step="1" autocomplete="off" value={typed("sondages", "seuilDebatPct", sondages.seuilDebatPct)} aria-invalid={invalid("sondages", "seuilDebatPct")} aria-describedby={errorIn("sondages") ? "err-sondages" : undefined} />
						</div>
						<div class="field">
							<span class="line">
								<label class="lbl" for="sondage-anon">Répondants minimum</label>
								<HelpButton id="aide-anon" subject="le minimum de répondants" text="Sous ce nombre de répondants, les résultats d'un sondage anonyme ne sont montrés à personne : une répartition trop petite désignerait des personnes. Chaque sondage garde le seuil réglé à sa création." />
							</span>
							<input id="sondage-anon" name="seuilAnonymeMin" type="number" inputmode="numeric" min="3" max="50" step="1" autocomplete="off" value={typed("sondages", "seuilAnonymeMin", sondages.seuilAnonymeMin)} aria-invalid={invalid("sondages", "seuilAnonymeMin")} aria-describedby={errorIn("sondages") ? "err-sondages" : undefined} />
						</div>
						<button type="submit" class="btn" aria-disabled={guard.pending ? "true" : undefined}>Enregistrer les sondages</button>
					</form>
				</SettingsSection>
			{/if}
		</SettingsRows>
	{/if}

	<SettingsRows label="Rôles et départ">
		{#if data.isAdmin}
			<SettingsSection id="roles" title="Rôles et administration" tone="danger">
				<a class="standalone-link" href="/groupes/{data.groupId}?onglet=membres">Voir les membres et leurs rôles</a>
				<p class="hint">Vous deviendrez modérateur : vous ne pourrez plus changer les rôles ni les paramètres. Une confirmation vous sera demandée.</p>
				<a class="btn secondary" href="/groupes/{data.groupId}/parametres/transfert">Transférer l'administration</a>
			</SettingsSection>
		{/if}
		<SettingsLink href="/groupes/{data.groupId}/quitter" title="Quitter le groupe" tone="danger" />
	</SettingsRows>
{/if}

<style>
	.ctx {
		margin: calc(var(--space-2) * -1) 0 var(--space-3) 52px;
		color: var(--color-ink-soft);
		font-size: var(--text-small);
		overflow-wrap: break-word;
	}

	.line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
	}
</style>
