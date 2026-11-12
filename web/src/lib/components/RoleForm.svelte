<script lang="ts">
	import VisuallyHidden from "./VisuallyHidden.svelte";
	import { ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, type Role } from "$lib/roles";

	/**
	 * Choix du rôle d'un membre (administrateur seulement). Formulaire GET : il mène à la page de confirmation, rien n'est modifié ici.
	 * Fonctionne sans JavaScript. Chaque option a sa description liée par aria-describedby ; le rôle actuel est dit en texte.
	 */
	let {
		groupId,
		userId,
		name,
		currentRole,
		self = false,
		onlyAdmin = false,
		transferHref,
	}: {
		groupId: string;
		userId: string;
		name: string;
		currentRole: Role;
		self?: boolean;
		/** Vrai quand cette personne est le seul administrateur actif : elle ne peut pas être rétrogradée. */
		onlyAdmin?: boolean;
		transferHref: string;
	} = $props();

	const locked = $derived(self && onlyAdmin && currentRole === "ADMINISTRATEUR");
</script>

<section aria-labelledby="role-titre" id="role" class="role-section">
	<h2 id="role-titre">Rôle dans le groupe</h2>
	<p class="current">Rôle actuel de {name} : <strong>{ROLE_LABELS[currentRole]}</strong></p>

	{#if locked}
		<p class="notice" data-testid="last-admin-notice">
			Vous êtes le seul administrateur : désignez-en un autre avant de changer votre rôle.
			<a class="standalone-link" href={transferHref}>Transférer l'administration</a>
		</p>
	{/if}

	<form method="get" action={`/groupes/${groupId}/membres/${userId}/role`}>
		<fieldset>
			<legend>Nouveau rôle de {name}</legend>
			{#each ROLES as role (role)}
				<div class="option">
					<input
						type="radio"
						id={`role-${role}`}
						name="role"
						value={role}
						checked={role === currentRole}
						disabled={locked && role !== currentRole}
						aria-describedby={`role-${role}-desc`}
					/>
					<label for={`role-${role}`}>
						<span class="label-name">{ROLE_LABELS[role]}{#if role === currentRole}{" "}<span class="tag">(rôle actuel)</span>{/if}</span>
						<span class="desc" id={`role-${role}-desc`}>{ROLE_DESCRIPTIONS[role]}</span>
					</label>
				</div>
			{/each}
		</fieldset>
		<button type="submit" disabled={locked}>Continuer vers la confirmation<VisuallyHidden> du rôle de {name}</VisuallyHidden></button>
	</form>
</section>

<style>
	.role-section {
		width: 100%;
		margin-top: 1rem;
		text-align: left;
	}
	h2 {
		font-size: 1.05rem;
		margin: 0 0 0.3rem;
	}
	.current {
		margin: 0 0 0.6rem;
		overflow-wrap: break-word;
	}
	.notice {
		border-left: 4px solid var(--color-warning-border);
		background: var(--color-warning-bg);
		padding: 0.5rem 0.8rem;
		margin: 0 0 0.75rem;
	}
	fieldset {
		border: 1px solid var(--color-border);
		border-radius: 8px;
		margin: 0 0 0.75rem;
		padding: 0.4rem 0.75rem 0.6rem;
		min-width: 0;
	}
	legend {
		font-weight: 700;
		padding: 0 0.3rem;
		overflow-wrap: break-word;
	}
	.option {
		display: flex;
		gap: 0.6rem;
		align-items: flex-start;
		min-height: 44px;
		padding: 0.45rem 0;
	}
	.option + .option {
		border-top: 1px solid var(--color-border);
	}
	input[type="radio"] {
		flex: none;
		width: 1.5rem;
		height: 1.5rem;
		margin: 0.1rem 0 0;
		accent-color: var(--color-accent);
	}
	label {
		display: flex;
		flex-direction: column;
		gap: 0.1rem;
		flex: 1;
		min-width: 0;
		cursor: pointer;
	}
	.label-name {
		font-weight: 600;
	}
	.tag,
	.desc {
		font-weight: 400;
		color: var(--color-ink-soft);
	}
	.desc {
		overflow-wrap: break-word;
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
	button:disabled,
	input:disabled + label {
		opacity: 0.6;
		cursor: not-allowed;
	}
</style>
