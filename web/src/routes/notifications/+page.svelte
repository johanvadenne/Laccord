<script lang="ts">
	import type { ActionData, PageData } from "./$types";

	let { data, form }: { data: PageData; form: ActionData } = $props();

	const DAY_LABEL_FORMATTER = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

	function dayLabel(day: string): string {
		// `day` est une date calendaire UTC "YYYY-MM-DD" (voir notificationLifecycle.groupByDay) :
		// on force midi UTC pour éviter qu'un fuseau horaire négatif ne fasse glisser l'affichage au jour précédent.
		const label = DAY_LABEL_FORMATTER.format(new Date(`${day}T12:00:00Z`));
		return label.charAt(0).toUpperCase() + label.slice(1);
	}

	// Liens de pagination : conservent le filtre de groupe ; `depuis` = nombre de notifications déjà passées (plus récentes).
	function pageHref(offset: number): string {
		const params = new URLSearchParams();
		if (data.activeGroupId) params.set("groupe", data.activeGroupId);
		if (offset > 0) params.set("depuis", String(offset));
		const query = params.toString();
		return query ? `/notifications?${query}` : "/notifications";
	}
	const totalCount = $derived(data.days.reduce((sum, d) => sum + d.notifications.length, 0));
	const unreadInView = $derived(data.days.reduce((sum, d) => sum + d.notifications.filter((n) => !n.luAt).length, 0));
</script>

<svelte:head>
	<title>Notifications — Laccord</title>
</svelte:head>

<h1>Centre de notifications</h1>
<p><a class="standalone-link" href="/parametres/notifications">Régler mes préférences de notifications</a></p>

<nav aria-label="Filtrer par groupe" class="group-filter">
	<a href="/notifications" aria-current={data.activeGroupId === null ? "page" : undefined}>Tous les groupes</a>
	{#each data.groups as group (group.id)}
		<a href={`/notifications?groupe=${group.id}`} aria-current={data.activeGroupId === group.id ? "page" : undefined}>{group.name}</a>
	{/each}
</nav>

{#if form && "allRead" in form}
	<p class="confirmation" role="status">Toutes les notifications ont été marquées comme lues.</p>
{/if}

<form method="post" action="?/toutLire" class="tout-lire-form">
	<input type="hidden" name="groupId" value={data.activeGroupId ?? ""} />
	<button type="submit" disabled={unreadInView === 0}>Tout lire{data.activeGroupId ? " (ce groupe)" : ""}</button>
</form>

{#if totalCount === 0}
	<p class="empty-state">
		Pas encore de notification{data.activeGroupId ? " pour ce groupe" : ""}. Les réponses à vos contributions, les
		décisions importantes de vos groupes et les sanctions éventuelles apparaîtront ici.
	</p>
{:else}
	{#each data.days as dayGroup (dayGroup.day)}
		<section aria-labelledby={`jour-${dayGroup.day}`} class="day-group">
			<h2 id={`jour-${dayGroup.day}`}>{dayLabel(dayGroup.day)}</h2>
			<ul class="notification-list">
				{#each dayGroup.notifications as notification (notification.id)}
					<li class={notification.luAt ? "notification-item" : "notification-item unread"}>
						<form method="post" action="?/ouvrir" class="notification-form">
							<input type="hidden" name="notificationId" value={notification.id} />
							<button type="submit" class="notification-button">
								{#if !notification.luAt}
									<span class="sr-only">(Non lue)</span>
								{/if}
								{#if notification.important}
									<span class="important-badge" aria-label="Importante">★</span>
								{/if}
								<span class="notification-titre">{notification.titre}</span>
								{#if notification.groupedCount > 1}
									<span class="grouped-badge" aria-hidden="true">×{notification.groupedCount}</span>
								{/if}
							</button>
						</form>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
{/if}

{#if data.previousOffset !== null || data.nextOffset !== null}
	<nav class="paging" aria-label="Pages de notifications">
		{#if data.previousOffset !== null}
			<a class="standalone-link" href={pageHref(data.previousOffset)}>Notifications plus récentes</a>
		{/if}
		{#if data.nextOffset !== null}
			<a class="standalone-link" href={pageHref(data.nextOffset)}>Notifications plus anciennes</a>
		{/if}
	</nav>
{/if}

<style>
	.paging {
		display: flex;
		gap: 1.5rem;
		flex-wrap: wrap;
		margin: 1.5rem 0;
	}

	.group-filter {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 1rem 0;
	}

	.group-filter a {
		display: inline-flex;
		align-items: center;
		min-height: 44px;
		padding: 0.3rem 0.9rem;
		border: 1px solid var(--color-border);
		border-radius: 999px;
		text-decoration: none;
		font-size: 0.9rem;
	}

	.group-filter a[aria-current="page"] {
		background: var(--color-accent);
		color: var(--color-accent-contrast);
		border-color: var(--color-accent);
	}

	.confirmation {
		color: var(--color-accent-dark);
		background: var(--color-tint);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		padding: 0.4rem 0.7rem;
		max-width: 36em;
		font-size: 0.9rem;
		margin: 0.5rem 0;
	}

	.tout-lire-form {
		margin: 0.5rem 0 1.5rem;
	}

	.tout-lire-form button {
		padding: 0.5rem 0.9rem;
		background: var(--color-surface);
		color: var(--color-ink);
		border: 1px solid var(--color-accent);
		border-radius: 6px;
		font-weight: 600;
		cursor: pointer;
	}

	.tout-lire-form button:disabled {
		opacity: 0.5;
		cursor: default;
	}

	.empty-state {
		color: var(--color-ink-soft);
		max-width: 36em;
	}

	.day-group {
		margin-top: 1.5rem;
	}

	.day-group h2 {
		font-size: 1rem;
		text-transform: capitalize;
		color: var(--color-ink-soft);
		border-bottom: 1px solid var(--color-border);
		padding-bottom: 0.3rem;
	}

	.notification-list {
		list-style: none;
		padding: 0;
		margin: 0.5rem 0;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.notification-form {
		margin: 0;
	}

	.notification-button {
		width: 100%;
		text-align: left;
		display: flex;
		align-items: baseline;
		gap: 0.5rem;
		padding: 0.7rem 0.9rem;
		border: 1px solid var(--color-border);
		border-radius: 8px;
		background: var(--color-surface);
		color: var(--color-ink);
		cursor: pointer;
		font-size: 0.95rem;
	}

	.notification-item.unread .notification-button {
		border-left: 4px solid var(--color-accent);
		font-weight: 700;
		background: var(--color-tint);
	}

	.notification-button:hover,
	.notification-button:focus-visible {
		border-color: var(--color-accent);
	}

	.important-badge {
		color: var(--color-warning-border);
	}

	.grouped-badge {
		margin-left: auto;
		font-size: 0.8rem;
		color: var(--color-ink-soft);
		font-weight: 400;
		white-space: nowrap;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
</style>
