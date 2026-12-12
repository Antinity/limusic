<script lang="ts">
	// Spotify's square card: a 6px-cornered cover (round for an artist), a one-line title and a
	// two-line subtitle, no box until hovered. The green play button sits on the cover's corner and
	// comes up on hover, and stays while the card is what is playing. Clicking opens the item (a song
	// plays); right-clicking opens its menu.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { ListRestartIcon } from '@hugeicons/core-free-icons';
	import LogoMark from '../LogoMark.svelte';
	import ItemMenu from '../ItemMenu.svelte';
	import ExplicitIcon from '../ExplicitIcon.svelte';
	import LiveBadge from '../LiveBadge.svelte';
	import SpPlayButton from './SpPlayButton.svelte';
	import { ON_REPEAT_ID, togglePause, type BrowseItem } from '$lib/api';
	import { openItem, playItem } from '$lib/browse';
	import { playback } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { t } from '$lib/i18n.svelte';

	let { item, subtitle }: { item: BrowseItem; subtitle?: string } = $props();

	const round = $derived(item.kind === 'artist');
	// Playing from this card: its queue's source (a playlist, album or artist), or the song itself.
	const active = $derived(
		item.kind === 'song'
			? playback.now?.videoId === item.id
			: playback.queue.sourceId === item.id && !!playback.queue.items[playback.queue.currentIndex]
	);
	const playing = $derived(active && !playback.paused);

	let busy = $state(false);
	async function play() {
		if (active) return togglePause();
		busy = true;
		try {
			await playItem(item);
		} finally {
			busy = false;
		}
	}
	let failed = $state(false);
</script>

<div class="group relative" data-ctx>
	<div
		role="button"
		tabindex="0"
		class="flex h-full cursor-pointer flex-col gap-2 rounded-md p-3 transition-colors duration-200 hover:bg-[#1f1f1f]"
		onclick={() => openItem(item)}
		onkeydown={(e) => {
			if (e.target !== e.currentTarget) return;
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				openItem(item);
			}
		}}
		title={item.title}
	>
		<div class="relative aspect-square w-full">
			<div
				class="absolute inset-0 overflow-hidden bg-[#282828] {round
					? 'rounded-full'
					: 'rounded-md'}"
			>
			{#if item.id === ON_REPEAT_ID}
				<div class="flex h-full w-full items-center justify-center bg-primary/15 text-primary">
					<HugeiconsIcon icon={ListRestartIcon} class="h-1/3 w-1/3" />
				</div>
			{:else if item.thumbnail && !failed}
				<img
					src={thumb(item.thumbnail, 300)}
					alt=""
					class="h-full w-full object-cover"
					loading="lazy"
					draggable="false"
					onerror={() => (failed = true)}
				/>
			{:else}
				<LogoMark class="absolute inset-0 m-auto size-1/2 text-white/20" />
			{/if}
			{#if item.live}
				<div class="absolute left-2 top-2"><LiveBadge onArt /></div>
			{/if}
			</div>
			<!-- Up 8px and in on hover, as Spotify's slides in; it stays while this card is playing. -->
			<SpPlayButton
				size="md"
				{playing}
				{busy}
				label={playing ? t('player.pause') : t('a11y.play_item', { title: item.title })}
				onclick={play}
				class="absolute bottom-2 right-2 shadow-[0_8px_8px_rgb(0_0_0/0.3)] transition-[opacity,translate,transform] duration-200 ease-out {active ||
				busy
					? 'translate-y-0 opacity-100'
					: 'translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 focus-visible:translate-y-0 focus-visible:opacity-100'}"
			/>
		</div>
		<div class="min-w-0">
			<p class="truncate text-base text-white">{item.title}</p>
			{#if subtitle ?? item.subtitle ?? item.explicit}
				<p class="line-clamp-2 text-sm leading-snug text-[#b3b3b3]">
					{#if item.explicit}<ExplicitIcon class="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{/if}{subtitle ??
						item.subtitle}
				</p>
			{/if}
		</div>
	</div>
	<ItemMenu {item} triggerClass="sr-only" />
</div>
