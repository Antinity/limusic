<script lang="ts">
	// What stays of the right panel while it is closed, as Spotify's: a thin panel with an arrow back.
	// Hovering it lets a sliver of the panel peek out over the page's edge (the cover, dimmed, behind
	// the arrow), and a click opens the panel itself. The peek moves by transform and opacity alone,
	// so the hover never lays the page out again.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ArrowLeft01Icon } from '@hugeicons/core-free-icons';
	import { playback } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { setPanel } from '$lib/spotify.svelte';
	import { t } from '$lib/i18n.svelte';
</script>

<button
	data-sp-strip
	class="group relative ml-2 flex h-full w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-[#121212] text-[#b3b3b3]"
	onclick={() => setPanel('np')}
	aria-label={t('spotify.show_panel')}
	title={t('spotify.show_panel')}
>
	<span
		class="pointer-events-none absolute inset-y-0 right-0 w-24 translate-x-3 overflow-hidden rounded-lg bg-[#121212] opacity-0 shadow-[-8px_0_16px_rgb(0_0_0/0.5)] transition-[opacity,translate] duration-250 ease-[cubic-bezier(0.32,0.72,0,1)] group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100"
		aria-hidden="true"
	>
		{#if playback.now?.thumbnail}
			<img
				src={thumb(playback.now.thumbnail, 400)}
				alt=""
				class="absolute left-3 top-14 size-40 max-w-none rounded-lg object-cover opacity-40"
			/>
		{/if}
		<span class="absolute left-3 top-[14.5rem] w-40 truncate text-2xl font-bold text-white/40">{playback.now?.title}</span>
		<span class="absolute inset-0 bg-[linear-gradient(to_right,rgb(18_18_18/0.2),#121212_75%)]"></span>
	</span>
	<HugeiconsIcon
		icon={ArrowLeft01Icon}
		class="relative h-5 w-5 transition-colors duration-150 group-hover:text-white"
	/>
</button>
