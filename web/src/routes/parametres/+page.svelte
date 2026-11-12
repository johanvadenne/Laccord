<script lang="ts">
	import { enhance } from "$app/forms";
	import { initialsOf } from "$lib/format";
	import { keepFocus } from "$lib/keepFocus";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const user = $derived(data.user);

	const nameError = $derived(form && "error" in form && form.scope === "name" ? form.error : null);
	const groupError = $derived(form && "error" in form && form.scope === "group" ? form.error : null);
	const errorGroupId = $derived(form && "groupId" in form ? String(form.groupId) : null);
	const singleWord = $derived((user?.name ?? "").trim().split(/\s+/).filter(Boolean).length < 2);
</script>

<svelte:head>
	<title>Paramètres, profil — Laccord</title>
</svelte:head>

<h1>Paramètres</h1>

<section aria-labelledby="h-profil">
	<h2 id="h-profil">Profil</h2>
	<div class="identity">
		<span class="avatar-preview" aria-hidden="true">{initialsOf(user?.name ?? null, user?.email ?? "")}</span>
		<p class="hint">Vos initiales servent d'avatar : aucune photo n'est stockée.</p>
	</div>

	{#if form && "nameUpdated" in form}
		<p class="confirmation" role="status">Votre nom est enregistré.</p>
	{/if}
	<form method="post" action="?/name" use:enhance={keepFocus} class="stack">
		<label for="nom-principal">Nom affiché <span class="req">(obligatoire)</span></label>
		<p id="nom-principal-aide" class="hint">
			C'est votre nom principal : il s'affiche par défaut dans tous vos groupes (R-1300). 80 caractères au plus.
		</p>
		<input
			id="nom-principal"
			name="name"
			type="text"
			required
			maxlength="80"
			autocomplete="name"
			value={user?.name ?? ""}
			aria-describedby={nameError ? "nom-principal-aide nom-principal-erreur" : "nom-principal-aide"}
			aria-invalid={nameError ? "true" : undefined}
		/>
		{#if nameError}
			<p id="nom-principal-erreur" class="field-error" role="alert">{nameError}</p>
		{/if}
		<button type="submit">Enregistrer mon nom</button>
	</form>
</section>

<section aria-labelledby="h-groupes">
	<h2 id="h-groupes">Mon nom dans chaque groupe</h2>
	<p class="hint">
		Vous pouvez choisir un autre nom dans un groupe, surnom compris (par exemple « Marie » entre amis, « Marie Dupont » à la mairie).
		Les administrateurs du groupe voient toujours votre nom principal à côté, et le nom choisi reste soumis à la charte du groupe.
	</p>
	{#if data.groupes.length === 0}
		<p class="empty">Vous n'êtes membre actif d'aucun groupe pour l'instant : le nom par groupe apparaîtra ici dès que vous en rejoindrez un.</p>
	{:else}
		<ul class="groups">
			{#each data.groupes as groupe (groupe.groupId)}
				<li id={`groupe-${groupe.groupId}`}>
					<h3>{groupe.groupName}</h3>
					{#if form && "groupUpdated" in form && form.groupUpdated === groupe.groupId}
						<p class="confirmation" role="status">
							{form.cleared ? "Votre nom principal s'affichera dans ce groupe." : "Votre nom dans ce groupe est enregistré."}
						</p>
					{/if}
					{#if groupe.nomPrenomExiges}
						<p class="notice">
							Ce groupe exige votre nom et votre prénom (R-1302) : votre nom principal s'affiche, le surnom n'est pas autorisé.
							{#if singleWord}
								Votre nom principal ne comporte qu'un mot : complétez-le ci-dessus avec votre prénom et votre nom.
							{/if}
						</p>
					{:else}
						<form method="post" action="?/groupName" use:enhance={keepFocus} class="stack">
							<input type="hidden" name="groupId" value={groupe.groupId} />
							<label for={`nom-${groupe.groupId}`}>Nom dans « {groupe.groupName} »</label>
							<input
								id={`nom-${groupe.groupId}`}
								name="name"
								type="text"
								maxlength="80"
								value={groupe.displayName ?? ""}
								placeholder={user?.name ?? ""}
								aria-describedby={`aide-${groupe.groupId}${groupError && errorGroupId === groupe.groupId ? ` erreur-${groupe.groupId}` : ""}`}
								aria-invalid={groupError && errorGroupId === groupe.groupId ? "true" : undefined}
							/>
							<p id={`aide-${groupe.groupId}`} class="hint">Laissez vide pour utiliser votre nom principal.</p>
							{#if groupError && errorGroupId === groupe.groupId}
								<p id={`erreur-${groupe.groupId}`} class="field-error" role="alert">{groupError}</p>
							{/if}
							<div class="row">
								<button type="submit">Enregistrer</button>
								{#if groupe.displayName}
									<button type="submit" name="clear" value="1" class="secondary">Utiliser mon nom principal</button>
								{/if}
							</div>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	{#if groupError && !errorGroupId}
		<p class="field-error" role="alert">{groupError}</p>
	{/if}
</section>

<style>
	section {
		margin-top: 1.75rem;
	}
	.identity {
		display: flex;
		align-items: center;
		gap: 0.9rem;
		flex-wrap: wrap;
	}
	.avatar-preview {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 56px;
		height: 56px;
		border-radius: 50%;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		font-weight: 800;
		font-size: 1.2rem;
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
		max-width: 28em;
	}
	input[type="text"] {
		padding: 0.5rem 0.65rem;
		border: 1px solid var(--color-muted-border);
		border-radius: 6px;
		background: var(--color-surface);
		color: var(--color-ink);
		font: inherit;
	}
	.groups {
		list-style: none;
		padding: 0;
		margin: 0;
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}
	.groups li {
		border: 1px solid var(--color-border);
		border-radius: 8px;
		padding: 0.75rem 1rem;
		background: var(--color-surface);
	}
	h3 {
		margin: 0 0 0.4rem;
		font-size: 1.05rem;
	}
	.row {
		display: flex;
		gap: 0.6rem;
		flex-wrap: wrap;
	}
	.hint {
		color: var(--color-ink-soft);
		margin: 0.2rem 0;
		max-width: 40em;
	}
	.req {
		font-weight: 400;
		color: var(--color-ink-soft);
	}
	.empty,
	.notice {
		border-left: 4px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		padding: 0.5rem 0.8rem;
		max-width: 40em;
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
		margin: 0.2rem 0;
	}
	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.4rem 0.7rem;
		max-width: 36em;
	}
	button {
		align-self: flex-start;
		min-height: 44px;
		padding: 0.4rem 1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}
	button.secondary {
		background: var(--color-surface);
		color: var(--color-ink);
		border: 1px solid var(--color-muted-border);
	}
</style>
