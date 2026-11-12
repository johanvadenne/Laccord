<script lang="ts">
	import { ROLE_LABELS, type Role } from "$lib/roles";

	/**
	 * Liste de choix d'UN membre actif (transfert de l'administration). Formulaire GET qui mène à la confirmation : rien n'est modifié ici.
	 * Étiquetée par le nom du groupe (fieldset/legend), rôle de chacun dit en texte, utilisable sans JavaScript.
	 */
	import { tick } from "svelte";

	let {
		groupId,
		groupName,
		members,
		error = null,
		selected = null,
	}: {
		groupId: string;
		groupName: string;
		/** `suspended` : suspension en cours, la personne ne peut pas devenir administrateur (choix désactivé, dit en texte). */
		members: Array<{ userId: string; name: string | null; role: Role; suspended?: boolean }>;
		error?: string | null;
		selected?: string | null;
	} = $props();

	let errorEl: HTMLElement | undefined = $state();
	const choosable = $derived(members.filter((m) => !m.suspended));

	// Une erreur déjà présente au chargement de la page (redirection) n'est pas annoncée par une région role="alert" : on déplace le focus dessus.
	$effect(() => {
		if (error && errorEl) void tick().then(() => errorEl?.focus());
	});
</script>

{#if choosable.length === 0}
	<p class="empty" data-testid="no-candidates">
		Personne d'autre n'est membre actif de <strong>{groupName}</strong> pour le moment. Invitez des membres, puis validez leur adhésion : vous
		pourrez ensuite leur transférer l'administration.
	</p>
	<p><a class="standalone-link" href={`/groupes/${groupId}/inviter`}>Inviter des membres</a></p>
{:else}
	{#if error}
		<p class="field-error" id="transfert-erreur" tabindex="-1" bind:this={errorEl}>{error}</p>
	{/if}
	<form method="get" action={`/groupes/${groupId}/parametres/transfert/confirmer`}>
		<fieldset aria-describedby={error ? "transfert-erreur" : undefined}>
			<legend>Nouvel administrateur de {groupName}</legend>
			{#each members as member, i (member.userId)}
				<div class="option">
					<input
						type="radio"
						id={`cible-${member.userId}`}
						name="userId"
						value={member.userId}
						required={i === members.findIndex((m) => !m.suspended)}
						disabled={member.suspended === true}
						checked={member.userId === selected}
					/>
					<label for={`cible-${member.userId}`}>
						<span class="who">{member.name ?? "(nom non renseigné)"}</span>
						<span class="role">{ROLE_LABELS[member.role]}{#if member.suspended} — suspendu : ne peut pas devenir administrateur{#if member.role === "ADMINISTRATEUR"}{" "}et n'est pas compté comme administrateur{/if}{/if}</span>
					</label>
				</div>
			{/each}
		</fieldset>
		<button type="submit">Continuer vers la confirmation</button>
	</form>
{/if}

<style>
	fieldset {
		border: 1px solid var(--color-border);
		border-radius: 8px;
		margin: 0 0 0.75rem;
		padding: 0.4rem 0.75rem 0.6rem;
		min-width: 0;
		max-width: 38em;
	}
	legend {
		font-weight: 700;
		padding: 0 0.3rem;
		overflow-wrap: break-word;
	}
	.option {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		min-height: 44px;
	}
	.option + .option {
		border-top: 1px solid var(--color-border);
	}
	input[type="radio"] {
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		margin: 0;
		accent-color: var(--color-accent);
	}
	label {
		display: flex;
		flex-wrap: wrap;
		gap: 0.1rem 0.75rem;
		align-items: baseline;
		flex: 1;
		min-width: 0;
		min-height: 44px;
		align-content: center;
		cursor: pointer;
	}
	.who {
		font-weight: 600;
		overflow-wrap: break-word;
	}
	.role {
		color: var(--color-ink-soft);
	}
	.empty {
		max-width: 38em;
		border-left: 4px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		padding: 0.5rem 0.8rem;
	}
	.field-error {
		color: var(--color-error);
		background: var(--color-error-bg);
		border: 1px solid var(--color-error);
		border-radius: 6px;
		padding: 0.5rem 0.8rem;
		max-width: 38em;
	}
	button {
		min-height: 44px;
		padding: 0.4rem 1.1rem;
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border: none;
		border-radius: 6px;
		font-weight: 700;
		cursor: pointer;
	}
</style>
