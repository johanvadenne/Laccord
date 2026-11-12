<script lang="ts">
	import EventResponseButtons from "$lib/components/EventResponseButtons.svelte";
	import PollAnswerForm from "$lib/components/PollAnswerForm.svelte";
	import { CATEGORY_LABELS, formatEventWhen, STATUS_LABELS } from "$lib/events";
	import { formatLongDate } from "$lib/dates";
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const inv = $derived(data.invitation);
	const ev = $derived(inv.evenement);
	const poll = $derived(inv.sondage);
	const now = $derived(new Date(data.now));
	const scope = $derived(form && "scope" in form ? form.scope : null);
	const message = $derived(form && "message" in form && form.message ? form.message : null);
	const error = $derived(form && "error" in form && form.error ? form.error : null);

	const who = $derived(inv.invitePar ? `${inv.invitePar} (groupe « ${inv.groupe} »)` : `Le groupe « ${inv.groupe} »`);
	const title = $derived(ev ? ev.titre : (poll?.question ?? "Invitation"));

	// Formes attendues par les composants de réponse des membres : la même saisie, les mêmes libellés.
	const eventForButtons = $derived(
		ev
			? {
					maReponse: ev.reponse ? { reponse: ev.reponse.reponse, personnes: ev.reponse.personnes, positionAttente: null } : null,
					canRespond: ev.peutRepondre,
					fenetreReponse: ev.peutRepondre ? ("OUVERTE" as const) : ("FERMEE" as const),
					statutAffiche: ev.statut,
					complet: false,
					listeAttenteActive: false,
					personnesMax: ev.personnesMax,
				}
			: null,
	);
	const pollForForm = $derived(
		poll
			? {
					format: poll.format,
					multiple: poll.multiple,
					options: poll.options.map((o) => ({ id: o.id, position: o.position, label: o.label, startsAt: o.debut, endsAt: o.fin })),
					monChoix: poll.reponses,
					aRepondu: poll.aRepondu,
					canRespond: poll.peutRepondre,
				}
			: null,
	);

	const dataNotice = $derived(
		poll?.anonyme
			? "Le sondage est anonyme : votre adresse et votre nom servent uniquement à vous envoyer cette invitation, et votre réponse est chiffrée par le serveur, puis mise sous scellé à la fin du sondage sans lien avec votre adresse : les organisateurs du groupe et quiconque lit la base sans la clé du serveur ne peuvent pas la relier à vous (ce n'est pas une protection contre celui qui détient à la fois la base et la clé du serveur)."
			: ev
				? "Votre adresse e-mail, le nom indiqué et votre réponse servent uniquement à organiser cet événement. Ils sont visibles des organisateurs du groupe."
				: "Votre adresse e-mail, le nom indiqué et votre réponse servent uniquement à recueillir l'avis du groupe. Ils sont visibles des organisateurs du groupe (le sondage est nominatif).",
	);
</script>

<svelte:head>
	<title>{title} — Invitation — {inv.groupe} — Laccord</title>
	<meta name="robots" content="noindex, nofollow" />
	<meta name="referrer" content="same-origin" />
</svelte:head>

<article class="invitation">
	<p class="origin">{who} vous invite {ev ? "à cet événement" : "à répondre à ce sondage"}.{inv.nom ? ` Invitation adressée à ${inv.nom}.` : ""}</p>

	<h1>{title}</h1>

	{#if ev}
		<p class="badges">
			<span class="tag">{CATEGORY_LABELS[ev.categorie]}</span>
			<span class="tag status" data-status={ev.statut}>{STATUS_LABELS[ev.statut]}</span>
		</p>
		<dl class="facts">
			<div>
				<dt>Quand</dt>
				<dd>{formatEventWhen(ev.debut, ev.fin, now)}</dd>
			</div>
			{#if ev.lieu}
				<div>
					<dt>Où</dt>
					<dd>{ev.lieu}</dd>
				</div>
			{/if}
		</dl>
		{#if ev.description}<p class="text">{ev.description}</p>{/if}
		{#if eventForButtons}
			<EventResponseButtons
				event={eventForButtons}
				message={scope === "reponse" ? message : null}
				error={scope === "reponse" ? error : null}
				countsInPlaces={false}
			/>
		{/if}
	{:else if poll && pollForForm}
		<p class="badges">
			<span class="tag">{poll.format === "DATES" ? "Sondage de dates" : "Question à choix"}</span>
			<span class="tag">{poll.anonyme ? "Sondage anonyme" : "Réponses nominatives"}</span>
		</p>
		<p class="meta">Réponses possibles jusqu'au {formatLongDate(poll.fin)}. Un sondage est indicatif : il prend la température du groupe, il ne remplace pas un vote.</p>
		<PollAnswerForm sondage={pollForForm} {now} message={scope === "reponse" ? message : null} error={scope === "reponse" ? error : null} />
	{/if}

	<section class="data" aria-labelledby="h-donnees">
		<h2 id="h-donnees">Qui vous écrit, et vos données</h2>
		<p><strong>Qui :</strong> {who}. Vous recevez cette invitation parce qu'un organisateur a saisi votre adresse e-mail.</p>
		<p><strong>À quoi servent vos données :</strong> {dataNotice}</p>
		<p><strong>Combien de temps :</strong> elles sont supprimées 30 jours après la fin {ev ? "de l'événement" : "du sondage"} (seuls les totaux sont conservés).</p>
		<p><strong>Aucun compte n'est nécessaire.</strong> Vous pouvez modifier votre réponse avec ce même lien tant que {ev ? "l'événement n'a pas commencé" : "le sondage est ouvert"}.</p>
	</section>

	<section class="erase" aria-labelledby="h-supprimer">
		<h2 id="h-supprimer">Supprimer mes données</h2>
		<p>Votre adresse, votre nom et votre réponse sont effacés tout de suite. Ce lien ne fonctionnera plus. Une confirmation vous sera demandée.</p>
		<p><a class="button-link" href="/i/{encodeURIComponent(data.token)}/supprimer">Supprimer mes données…</a></p>
		<p class="optout"><a class="standalone-link" href="/ne-plus-ecrire/{encodeURIComponent(data.token)}">Ne plus jamais recevoir d'invitation de Laccord</a></p>
	</section>
</article>

<style>
	.invitation {
		max-width: 40rem;
		margin: 0 auto;
		overflow-wrap: break-word;
	}

	.origin {
		margin: 0 0 0.5rem;
		color: var(--color-ink-soft);
		font-size: 0.95rem;
	}

	h1 {
		margin: 0.25rem 0 0.75rem;
		font-size: 1.6rem;
	}

	h2 {
		font-size: 1.15rem;
		margin: 0 0 0.5rem;
	}

	.badges {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin: 0 0 0.5rem;
	}

	.tag {
		display: inline-flex;
		align-items: center;
		border: 1.5px solid var(--color-ink-soft);
		border-radius: 6px;
		padding: 0.1rem 0.5rem;
		font-size: 0.85rem;
		font-weight: 700;
		background: var(--color-surface);
	}

	.tag.status[data-status="ANNULE"] {
		border-color: var(--color-error);
		color: var(--color-error);
		background: var(--color-error-bg);
	}

	.facts {
		margin: 0 0 0.75rem;
		display: grid;
		gap: 0.4rem;
	}

	.facts div {
		display: grid;
		grid-template-columns: 5rem minmax(0, 1fr);
		gap: 0.5rem;
	}

	dt {
		font-weight: 700;
	}

	dd {
		margin: 0;
		min-width: 0;
	}

	.text {
		white-space: pre-line;
		margin: 0 0 1rem;
	}

	.meta {
		margin: 0 0 0.75rem;
		color: var(--color-ink-soft);
	}

	.data,
	.erase {
		margin-top: 1.25rem;
		padding: 0.75rem 1rem 1rem;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-card);
		background: var(--color-surface);
	}

	.data p,
	.erase p {
		margin: 0 0 0.5rem;
	}

	a.button-link {
		display: inline-flex;
		align-items: center;
		min-height: 48px;
		padding: 0.4rem 1.1rem;
		border: 2px solid var(--color-error);
		border-radius: 10px;
		background: var(--color-surface);
		color: var(--color-error);
		font-weight: 700;
		text-decoration: none;
	}

	a.button-link:hover {
		background: var(--color-error-bg);
	}

	.optout {
		margin-top: 0.75rem;
	}
</style>
