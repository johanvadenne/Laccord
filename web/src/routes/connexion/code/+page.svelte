<script lang="ts">
	import { enhance } from "$app/forms";
	import AuthShell from "$lib/components/AuthShell.svelte";
	import StatusMessage from "$lib/components/StatusMessage.svelte";
	import { keepFocus } from "$lib/keepFocus";
	import { createSubmitGuard } from "$lib/submitGuard.svelte";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();
	const verifyGuard = createSubmitGuard();
	const resendGuard = createSubmitGuard();

	// Les actions nommées (?/verify, ?/resend) remplacent la requête de la page : seul l'identifiant d'invitation est reporté (l'adresse
	// e-mail vit dans un cookie court, jamais dans l'URL), sinon load() perdrait le contexte après un échec d'action.
	const actionQuery = $derived(data.invite ? `&invite=${encodeURIComponent(data.invite)}` : "");
	const error = $derived(form && "error" in form ? form.error : null);
	const resent = $derived(form && "resent" in form ? "Un nouveau code vient d'être envoyé." : null);
</script>

<svelte:head>
	<title>Saisir le code · Laccord</title>
</svelte:head>

<AuthShell
	title="Votre code"
	help={{
		id: "aide-code",
		subject: "le code",
		text: "Le code à 6 chiffres est dans l'e-mail reçu. Vous pouvez aussi ouvrir le lien de cet e-mail. Rien reçu ? Regardez vos courriers indésirables, puis demandez un nouveau code.",
	}}
>
	<p class="sent">Code envoyé à <strong class="addr">{data.email}</strong></p>

	<form method="post" action="?/verify{actionQuery}" class="add-form" novalidate use:enhance={verifyGuard.wrap()}>
		<div class="field">
			<!-- Un seul champ pour les 6 chiffres : annoncé comme un champ, accepte le collage du code. -->
			<label class="lbl" for="code">Code à 6 chiffres</label>
			<input
				id="code"
				name="code"
				type="text"
				inputmode="numeric"
				autocomplete="one-time-code"
				enterkeyhint="done"
				pattern="[0-9]{6}"
				maxlength="6"
				minlength="6"
				required
				class="code"
				aria-describedby={error ? "code-error" : undefined}
				aria-invalid={error ? "true" : undefined}
			/>
		</div>
		<StatusMessage message={error} tone="error" id="code-error" nonce={form} />
		<button type="submit" class="btn" aria-disabled={verifyGuard.pending ? "true" : undefined}>Me connecter</button>
	</form>

	<StatusMessage message={resent} tone="success" nonce={form} />

	<form method="post" action="?/resend{actionQuery}" class="again" use:enhance={resendGuard.wrap(keepFocus)}>
		{#if data.invite}<input type="hidden" name="invite" value={data.invite} />{/if}
		<button type="submit" class="btn secondary small" aria-disabled={resendGuard.pending ? "true" : undefined}>Renvoyer le code</button>
		<a class="btn ghost small" href="/connexion">Changer d'adresse</a>
	</form>
</AuthShell>

<style>
	.sent {
		margin: 0;
	}

	.addr {
		overflow-wrap: anywhere;
	}

	.code {
		font-size: 1.4rem;
		letter-spacing: 0.3em;
		text-align: center;
	}

	.again {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-4);
	}
</style>
