<script lang="ts">
	// Spotify mode's Home banner for the year's Recap, where Spotify puts Wrapped: up for the whole
	// Recap season (December and January), once the year has a play in it. Unlike RecapPopup's
	// one-time nudge it stays, as Wrapped's does. Recap's own lime and ink, so no theme hides it.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
	import * as api from '$lib/api';
	import { ui } from '$lib/player.svelte';
	import { recapYear, yearWindow } from '$lib/recap';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';

	const year = recapYear();
	let covers = $state<string[]>([]);
	let ready = $state(false);

	$effect(() => {
		if (year === null) return;
		let live = true;
		api.listeningStats(...yearWindow(year), 3).then(
			(s) => {
				if (!live || !s.topSongs.length) return;
				covers = [...new Set(s.topSongs.map((x) => x.song.thumbnail).filter((u): u is string => !!u))];
				ready = true;
			},
			() => {}
		);
		return () => (live = false);
	});
</script>

{#if ready && year !== null}
	<button
		class="relative flex w-full cursor-pointer items-center gap-6 overflow-hidden rounded-lg bg-[#B8F53A] px-6 py-5 text-left text-[#0D0B14] transition-colors duration-150 hover:bg-[#c4f75a]"
		onclick={() => (ui.recapOpen = true)}
		aria-label={t('spotify.recap_open')}
	>
		{#if covers.length}
			<span class="relative h-20 shrink-0" style:width="{80 + (covers.length - 1) * 20}px" aria-hidden="true">
				{#each covers as src, i (src)}
					<span
						class="absolute top-0 size-20 bg-white p-1.5 pb-3 shadow-md"
						style:left="{i * 20}px"
						style:rotate="{[-8, 2, 10][i]}deg"
						style:z-index={3 - i}
					>
						<img src={thumb(src, 160)} alt="" draggable="false" class="aspect-square w-full object-cover" />
					</span>
				{/each}
			</span>
		{/if}
		<span class="min-w-0 flex-1">
			<span class="block text-3xl font-black leading-tight tracking-tight">{t('recap.banner_title', { year })}</span>
			<span class="mt-1 block text-sm font-medium opacity-75">{t('recap.banner_body')}</span>
		</span>
		<span class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0D0B14] px-4 py-2 text-sm font-bold text-[#B8F53A]">
			{t('recap.open')}
			<HugeiconsIcon icon={ArrowRight01Icon} class="size-4" />
		</span>
	</button>
{/if}
