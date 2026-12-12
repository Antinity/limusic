<script lang="ts">
	// The right panel's lyrics card, as Spotify's "Lyrics preview": a window of lines in the song's
	// colour. Sung lines are white and the ones to come a pale tint of the card, and the window glides
	// up to keep the line being sung at its top. Unsynced lyrics sit still from the top. A click
	// anywhere on the lines opens the full lyrics. The card isn't there for a song without lyrics.
	//
	// The lyrics come from the same per-window store as the line under the cover (nowlyrics), so this
	// and the lyrics view never fetch twice. Line-level only: the position's 4 Hz ticks are enough to
	// move between lines, so it needs no frame clock (docs/UI-PERFORMANCE.md).
	import * as api from '$lib/api';
	import { lyricsFor, nowLyrics, setNowLyrics } from '$lib/nowlyrics.svelte';
	import { playback } from '$lib/player.svelte';
	import { lyricsPaint } from '$lib/spotify.svelte';
	import { t } from '$lib/i18n.svelte';

	let { tint, onopen }: { tint: string | null; onopen: () => void } = $props();

	$effect(() => {
		const now = playback.now;
		if (!now || nowLyrics.id === now.videoId) return;
		lyricsFor(now).then((l) => setNowLyrics(now.videoId, l), () => {});
	});

	const lyrics = $derived(nowLyrics.id === playback.now?.videoId ? nowLyrics.lyrics : null);
	const lines = $derived(
		lyrics && !lyrics.instrumental ? lyrics.lines.filter((l: api.LyricLine) => l.text.trim() && l.text.trim() !== '♪') : []
	);
	const ms = $derived(playback.position * 1000 - (lyrics?.offset_ms ?? 0));
	// The last line whose cue has passed; -1 before the first, and always for unsynced lyrics.
	const at = $derived.by(() => {
		if (!lyrics?.synced) return -1;
		let i = -1;
		for (const [j, l] of lines.entries()) {
			if (l.time_ms === undefined) continue;
			if (l.time_ms > ms) break;
			i = j;
		}
		return i;
	});

	let els = $state<HTMLElement[]>([]);
	const offset = $derived(els[Math.max(0, at)]?.offsetTop ?? 0);
	// The lyrics' own background (Spotify mode's choice: the cover's colour, or one of your own).
	const paint = $derived(lyricsPaint(tint));
</script>

{#if lines.length}
	<section
		class="flex flex-col gap-3 overflow-hidden rounded-lg p-4"
		style:background={paint.background}
		style:color={paint.text}
	>
		<h3 class="text-base font-bold">{t('spotify.lyrics_preview')}</h3>
		<button
			class="sp-lyr-window relative h-[11.5rem] cursor-pointer overflow-hidden text-left"
			onclick={onopen}
			aria-label={t('spotify.show_lyrics')}
		>
			<div class="sp-lyr-lines" style:transform="translateY({-offset}px)">
				{#each lines as line, i (i)}
					<p
						bind:this={els[i]}
						class="pb-2 text-2xl font-bold leading-tight tracking-[-0.01em] transition-colors duration-300"
						style:color={i <= at ? paint.text : paint.dim}
						style:opacity={i < at ? 0.75 : 1}
					>
						{line.text}
					</p>
				{/each}
			</div>
		</button>
		<button
			class="self-end rounded-full bg-white px-4 py-1 text-sm font-bold text-black transition-[background-color] duration-150 hover:bg-[#f0f0f0]"
			onclick={onopen}
		>
			{t('spotify.show_lyrics')}
		</button>
	</section>
{/if}

<style>
	/* Lines fade out at the bottom of the window, as Spotify's do. */
	.sp-lyr-window {
		mask-image: linear-gradient(to bottom, #000 65%, transparent);
	}
	/* Glides between lines the way iOS scrolls a list: quick to leave, long to settle. */
	.sp-lyr-lines {
		transition: transform 0.6s cubic-bezier(0.32, 0.72, 0, 1);
	}
	@media (prefers-reduced-motion: reduce) {
		.sp-lyr-lines {
			transition: none;
		}
	}
</style>
