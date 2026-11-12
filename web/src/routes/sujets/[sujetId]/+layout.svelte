<script lang="ts">
	import type { Snippet } from "svelte";
	import ReadOnlyBanner from "$lib/components/ReadOnlyBanner.svelte";
	import { readOnlyForms } from "$lib/readOnlyForms";
	import type { LayoutData } from "./$types";

	let { data, children }: { data: LayoutData; children: Snippet } = $props();
</script>

<!--
	R-320 : un projet clos est en lecture seule. Le bandeau l'explique en tête de page ; l'action `readOnlyForms`
	désactive les formulaires de contribution et de vote de la page et de ses sous-pages (l'API refuse de toute
	façon l'écriture avec PROJECT_CLOSED), mais PAS signaler / masquer (autorisés volontairement par l'API) ni
	les formulaires de lecture. Le contenu reste entièrement consultable.
-->
{#if data.projectClosedAt}
	<ReadOnlyBanner closedAt={data.projectClosedAt} projectHref={data.projectHref ?? undefined} />
	<div class="readonly" use:readOnlyForms>
		{@render children()}
	</div>
{:else}
	{@render children()}
{/if}

<style>
	.readonly {
		display: contents;
	}
</style>
