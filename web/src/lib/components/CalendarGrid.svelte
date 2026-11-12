<script lang="ts">
	import type { EventResponseDto } from "@laccord/api/contract";
	import { buildMonthGrid, formatEventHour, monthLabel, WEEKDAYS } from "$lib/events";

	// Vue calendrier mensuel : un VRAI tableau (caption, en-têtes de colonnes, une ligne par semaine). Chaque cellule dit
	// sa date puis ses événements en texte (« 15 novembre : Repas des anciens, 12 h »). Les événements sont des liens,
	// donc atteignables à la tabulation ; la navigation de mois se fait par des liens (parent). L'alternative liste est
	// toujours proposée par la page. Sur écran étroit, le titre est masqué visuellement (point repère de 44 px, infobulle
	// avec le titre) mais reste lu par les lecteurs d'écran.
	//
	// Clavier : les jours du mois forment UN seul arrêt de tabulation (tabindex itinérant) ; les flèches passent d'un
	// jour à l'autre (gauche/droite : ±1 jour, haut/bas : ±1 semaine), Début/Fin : lundi/dimanche de la semaine. Les liens
	// d'événements restent des arrêts de tabulation normaux.
	let {
		monthKey,
		evenements,
		hrefFor,
		today = null,
	}: {
		monthKey: string;
		evenements: EventResponseDto[];
		hrefFor: (e: EventResponseDto) => string;
		/** Jour courant `AAAA-MM-JJ` (heure de Paris), pour `aria-current="date"`. */
		today?: string | null;
	} = $props();

	const weeks = $derived(buildMonthGrid(monthKey, evenements));
	const inMonthDates = $derived(weeks.flat().filter((c) => c.inMonth).map((c) => c.date));

	// Jour qui porte l'arrêt de tabulation : le choix de l'utilisateur dans CE mois, sinon aujourd'hui, sinon le 1er.
	let chosen = $state<{ month: string; date: string } | null>(null);
	const activeDate = $derived.by(() => {
		if (chosen && chosen.month === monthKey && inMonthDates.includes(chosen.date)) return chosen.date;
		if (today && inMonthDates.includes(today)) return today;
		return inMonthDates[0] ?? null;
	});

	function onkeydown(event: KeyboardEvent): void {
		const target = event.target as HTMLElement | null;
		const td = target?.closest<HTMLElement>("td[data-date]");
		if (!td || event.altKey || event.ctrlKey || event.metaKey) return;
		const date = td.dataset.date ?? "";
		const index = inMonthDates.indexOf(date);
		if (index === -1) return;
		const column = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7; // lundi = 0
		let next = index;
		switch (event.key) {
			case "ArrowRight": next = index + 1; break;
			case "ArrowLeft": next = index - 1; break;
			case "ArrowDown": next = index + 7; break;
			case "ArrowUp": next = index - 7; break;
			case "Home": next = index - column; break;
			case "End": next = index + (6 - column); break;
			default: return;
		}
		event.preventDefault();
		next = Math.min(Math.max(next, 0), inMonthDates.length - 1);
		const nextDate = inMonthDates[next];
		if (!nextDate) return;
		chosen = { month: monthKey, date: nextDate };
		document.querySelector<HTMLElement>(`td[data-date="${nextDate}"]`)?.focus();
	}
	const dayLongFormatter = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: "long" });

	function dayText(date: string): string {
		const [y, m, d] = date.split("-").map(Number);
		return dayLongFormatter.format(new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1, 12)));
	}
</script>

<table class="calendar">
	<caption>{monthLabel(monthKey)}</caption>
	<thead>
		<tr>
			{#each WEEKDAYS as day (day.long)}
				<th scope="col" abbr={day.long}><span aria-hidden="true">{day.short}</span><span class="sr-only">{day.long}</span></th>
			{/each}
		</tr>
	</thead>
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<tbody {onkeydown}>
		{#each weeks as week, index (index)}
			<tr>
				{#each week as cell (cell.date)}
					<td
						class:outside={!cell.inMonth}
						class:today={today === cell.date}
						aria-current={today === cell.date ? "date" : undefined}
						data-date={cell.inMonth ? cell.date : undefined}
						tabindex={cell.inMonth ? (activeDate === cell.date ? 0 : -1) : undefined}
					>
						{#if cell.inMonth}
							<span class="day" aria-hidden="true">{cell.day}</span>
							<span class="sr-only">{dayText(cell.date)}{today === cell.date ? " (aujourd'hui)" : ""} :{cell.events.length === 0 ? " aucun événement" : ""}</span>
							{#if cell.events.length > 0}
								<ul>
									{#each cell.events as e (e.id)}
										<li>
											<a class="ev" class:cancelled={e.statutAffiche === "ANNULE"} href={hrefFor(e)} title={e.titre}>
												<span class="ev-title"
													>{e.titre}{e.statutAffiche === "ANNULE" ? " (annulé)" : ""}{cell.continued.includes(e) ? " (suite)" : `, ${formatEventHour(e.startsAt)}`}</span
												>
												<span class="ev-dot" aria-hidden="true">●</span>
											</a>
										</li>
									{/each}
								</ul>
							{/if}
						{:else}
							<span class="sr-only">Hors du mois</span>
						{/if}
					</td>
				{/each}
			</tr>
		{/each}
	</tbody>
</table>

<style>
	.calendar {
		width: 100%;
		table-layout: fixed;
		border-collapse: collapse;
		background: var(--color-surface);
	}

	caption {
		text-align: left;
		font-weight: 700;
		font-size: 1.15rem;
		padding: 0.4rem 0;
		text-transform: capitalize;
	}

	th,
	td {
		border: 1px solid var(--color-border);
		padding: 0.2rem;
		vertical-align: top;
		overflow-wrap: break-word;
	}

	th {
		background: var(--color-sunken);
		font-size: 0.85rem;
	}

	td {
		height: 3.4rem;
	}

	td.outside {
		background: var(--color-sunken);
	}

	td.today {
		outline: 3px solid var(--color-accent);
		outline-offset: -3px;
	}

	.day {
		display: block;
		font-weight: 700;
		font-size: 0.9rem;
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	td:focus-visible {
		outline: 3px solid var(--color-accent-dark);
		outline-offset: -3px;
	}

	.ev {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		min-width: 44px;
		color: var(--color-accent-dark);
		font-size: 0.8rem;
		font-weight: 600;
		text-decoration: underline;
	}

	.ev.cancelled {
		text-decoration: line-through;
	}

	/* Écran étroit : le titre est masqué visuellement (lu quand même), le point est la cible tactile. */
	.ev-title {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	@media (min-width: 720px) {
		td {
			height: 5.5rem;
		}

		.ev {
			justify-content: flex-start;
		}

		.ev-title {
			position: static;
			width: auto;
			height: auto;
			margin: 0;
			overflow: visible;
			clip: auto;
			white-space: normal;
		}

		.ev-dot {
			display: none;
		}
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		padding: 0;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}
</style>
