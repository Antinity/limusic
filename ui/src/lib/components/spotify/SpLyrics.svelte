<script lang="ts">
	// Spotify mode's lyrics outside the right panel. 'page': over the page's panel, as Spotify opens
	// them (positioned in layout.css, `[data-sp-overlay]`). 'full': the whole screen, the window put
	// in full screen the way theater mode does it, with the song and its controls along the bottom.
	// Both sit on the lyrics' own background (`lyricsPaint`: the cover's colour or one of your own),
	// and both can move the lyrics into the right panel instead. Going anywhere closes them, as
	// Spotify's do; Esc steps out of full screen first.
	import { onMount } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { fade } from 'svelte/transition';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Cancel01Icon,
		FullScreenIcon,
		MinimizeScreenIcon,
		SidebarRightIcon,
		PreviousIcon,
		NextIcon,
		PlayIcon,
		PauseIcon
	} from '@hugeicons/core-free-icons';
	import LyricsView from '../LyricsView.svelte';
	import ArtistLine from '../ArtistLine.svelte';
	import SpLyricsStyle from './SpLyricsStyle.svelte';
	import * as api from '$lib/api';
	import { playback } from '$lib/player.svelte';
	import { thumb } from '$lib/thumb';
	import { artTint, lyricsPaint, setPanel, sp } from '$lib/spotify.svelte';
	import { t } from '$lib/i18n.svelte';

	const full = $derived(sp.lyrics === 'full');
	const close = () => (sp.lyrics = false);
	beforeNavigate(close);

	const tint = artTint(() => thumb(playback.now?.thumbnail, 120));
	const paint = $derived(lyricsPaint(tint.current));

	// The window follows full screen in and out, through Rust as theater mode does (#139).
	$effect(() => {
		if (!full) return;
		api.theaterFullscreen(true).catch(() => {});
		return () => void api.theaterFullscreen(false).catch(() => {});
	});
	onMount(() => () => {
		if (sp.lyrics === 'full') sp.lyrics = false;
	});

	function toPanel() {
		sp.lyrics = false;
		setPanel('lyrics');
	}
	function onKey(e: KeyboardEvent) {
		if (e.key !== 'Escape' || e.defaultPrevented) return;
		sp.lyrics = full ? 'page' : false;
	}
</script>

<svelte:window onkeydown={onKey} />

{#snippet button(icon: typeof Cancel01Icon, label: string, run: () => void)}
	<button
		class="flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/30 text-white transition-colors duration-150 hover:bg-black/50"
		onclick={run}
		aria-label={label}
		title={label}
	>
		<HugeiconsIcon {icon} class="h-4 w-4" />
	</button>
{/snippet}

<section
	data-sp-overlay={full ? undefined : ''}
	data-beside={!full ? '' : undefined}
	class="flex flex-col overflow-hidden {full ? 'fixed inset-0 z-[55]' : 'absolute inset-y-0 z-20 rounded-lg'}"
	style:background={paint.background}
	style:--foreground={paint.text}
	style:--muted-foreground={paint.dim}
	style:color={paint.text}
	aria-label={t('spotify.lyrics_title')}
	transition:fade={{ duration: 180 }}
>
	<div class="flex shrink-0 items-center justify-end gap-2 p-4">
		<SpLyricsStyle />
		{@render button(SidebarRightIcon, t('spotify.lyrics_to_panel'), toPanel)}
		{#if full}
			{@render button(MinimizeScreenIcon, t('spotify.exit_fullscreen'), () => (sp.lyrics = 'page'))}
		{:else}
			{@render button(FullScreenIcon, t('spotify.fullscreen'), () => (sp.lyrics = 'full'))}
		{/if}
		{@render button(Cancel01Icon, t('spotify.close_lyrics'), close)}
	</div>
	<!-- A flex column: LyricsView is the flex child that scrolls, and only scrolls when its box is
	     held to the space left under the buttons. -->
	<div class="flex min-h-0 flex-1 flex-col">
		<LyricsView expanded />
	</div>
	{#if full && playback.now}
		<!-- Full screen hides the player bar, so the song and its controls come along. -->
		<div class="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-4 px-8 pb-8 pt-4">
			<div class="flex min-w-0 items-center gap-3">
				{#if playback.now.thumbnail}
					<img src={thumb(playback.now.thumbnail, 120)} alt="" class="size-14 shrink-0 rounded-[4px] object-cover" />
				{/if}
				<div class="min-w-0">
					<p class="truncate text-base font-bold">{playback.now.title}</p>
					<ArtistLine runs={playback.now.artistRuns} text={playback.now.artists} class="block truncate text-sm opacity-70" />
				</div>
			</div>
			<div class="flex items-center gap-4">
				{@render button(PreviousIcon, t('player.previous'), () => api.prevTrack())}
				<button
					class="flex size-14 cursor-pointer items-center justify-center rounded-full bg-white text-black transition-colors duration-150 hover:bg-[#e6e6e6]"
					onclick={() => api.togglePause()}
					aria-label={playback.paused ? t('player.play') : t('player.pause')}
				>
					<HugeiconsIcon icon={PauseIcon} altIcon={PlayIcon} showAlt={playback.paused} class="h-6 w-6 fill-current" />
				</button>
				{@render button(NextIcon, t('player.next'), () => api.nextTrack())}
			</div>
			<div></div>
		</div>
	{/if}
</section>
