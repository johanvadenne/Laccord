<script lang="ts">
	import type { AnnouncementLevelDto } from "@laccord/api/contract";
	import { LEVELS, LEVEL_COLORS } from "$lib/announcements";
	import Icon from "./Icon.svelte";

	// R-1023 : le niveau est dit par une icône ET un mot ; la couleur n'est qu'un renfort.
	// Le badge est décoratif pour les lecteurs d'écran quand `hidden` est vrai (le niveau est alors déjà dit
	// par le texte « Annonce urgente : … » qui précède le titre).
	let { level, hidden = false }: { level: AnnouncementLevelDto; hidden?: boolean } = $props();
	const info = $derived(LEVELS[level]);
	const colors = $derived(LEVEL_COLORS[level]);
</script>

<span
	class="badge"
	data-level={level}
	style:background={colors.bg}
	style:color={colors.fg}
	style:border-color={colors.border}
	aria-hidden={hidden ? "true" : undefined}
>
	<Icon name={info.icon} size={16} />
	<span>{info.label}</span>
</span>

<style>
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		border: 1.5px solid;
		border-radius: 6px;
		padding: 0.1rem 0.5rem;
		font-size: 0.85rem;
		font-weight: 700;
		line-height: 1.4;
		white-space: nowrap;
	}
</style>
