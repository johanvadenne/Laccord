<script lang="ts">
	import GroupForm from "$lib/components/GroupForm.svelte";
	import type { ActionData } from "./$types";

	let { form }: { form: ActionData } = $props();
</script>

<svelte:head>
	<title>Créer un groupe · Laccord</title>
</svelte:head>

<h1>Créer un groupe</h1>

<GroupForm {form} cancelHref="/groupes" />
