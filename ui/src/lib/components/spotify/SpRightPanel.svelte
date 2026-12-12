<script lang="ts">
	// Spotify mode's right-hand panel, beside the page rather than over it. 'np' is Spotify's Now
	// playing view: the song's Canvas (or its cover), title and artist, then cards for its lyrics,
	// its artist and what plays next. 'queue' and 'comments' reuse the regular panels' lists.
	import { MediaQuery } from 'svelte/reactivity';
	import { fly } from 'svelte/transition';
	import { quintOut } from 'svelte/easing';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Cancel01Icon,
		ArrowExpand01Icon,
		FullScreenIcon,
		Video01Icon,
		VideoOffIcon,
		PlusSignCircleIcon,
		CheckmarkCircle02Icon
	} from '@hugeicons/core-free-icons';
	import QueueList from '../QueueList.svelte';
	import CommentsView from '../CommentsView.svelte';
	import SpLyricsPreview from './SpLyricsPreview.svelte';
	import SpLyricsStyle from './SpLyricsStyle.svelte';
	import LyricsView from '../LyricsView.svelte';
	import ArtistLine from '../ArtistLine.svelte';
	import LogoMark from '../LogoMark.svelte';
	import * as api from '$lib/api';
	import type { ArtistPage, BrowseItem } from '$lib/api';
	import { artistPage } from '$lib/browse';
	import { thumb } from '$lib/thumb';
	import { np, noteLibrary, playback, toggleNowPlayingRating, toast } from '$lib/player.svelte';
	import { appearance } from '$lib/theme.svelte';
	import { canvasFor, canvasKnown, canvasLink, forgetCanvas, loadCanvasLink } from '$lib/canvas.svelte';
	import { artworkAccent } from '$lib/artcolor';
	import { canSwitch, pickVersion, videoSide } from '$lib/video.svelte';
	import { PANEL_MAX, PANEL_MIN, lyricsPaint, resizePanel, setPanel, sp } from '$lib/spotify.svelte';
	import SpResizer from './SpResizer.svelte';
	import { t } from '$lib/i18n.svelte';

	const now = $derived(playback.now);

	/** In and out of the row: the width and the gutter before it go from nothing to full, on an ease
	 *  that lands softly. Clipped meanwhile; the resizer in the gutter comes back once it is open. */
	function slideWidth(node: HTMLElement) {
		const w = node.offsetWidth;
		return {
			duration: still.current ? 0 : 380,
			easing: quintOut,
			css: (t: number) => `width:${t * w}px;margin-left:${t * 8}px;overflow:hidden;opacity:${Math.min(1, t * 2)}`
		};
	}
	const liked = $derived(playback.rating === 'like');

	// The Canvas, as the regular player view loads it (NowPlaying.svelte): only once Spotify is
	// connected, not for whoever asked for less motion, cached in Rust and in `canvasKnown`.
	loadCanvasLink();
	const still = new MediaQuery('prefers-reduced-motion: reduce');
	let canvasUrl = $state<string | null>(null);
	let canvasReady = $state(false);
	$effect(() => {
		const id = now?.videoId;
		canvasReady = false;
		if (sp.panel !== 'np' || !id || !canvasLink.connected || still.current || appearance.canvasHidden)
			return void (canvasUrl = null);
		const hit = canvasKnown(id);
		if (hit !== undefined) return void (canvasUrl = hit);
		canvasUrl = null;
		let live = true;
		canvasFor(id)
			.then((src) => live && (canvasUrl = src))
			.catch(() => {});
		return () => (live = false);
	});
	function canvasFailed() {
		if (now) forgetCanvas(now.videoId);
		canvasUrl = null;
	}
	function followPlayback(v: HTMLVideoElement) {
		if (playback.paused) v.pause();
		else v.play().catch(() => {});
	}
	const canvasShown = $derived(!!canvasUrl && canvasReady);

	// The lyrics card takes the song's colour, as Spotify's does.
	let tint = $state<string | null>(null);
	$effect(() => {
		const url = thumb(now?.thumbnail, 120);
		tint = null;
		if (!url) return;
		let live = true;
		artworkAccent(url).then((hex) => live && (tint = hex));
		return () => (live = false);
	});

	// About the artist: the first credited artist's page, from the same cache the artist route uses.
	const artistId = $derived(now?.artistId ?? now?.artistRuns?.find((r) => r.id)?.id ?? null);
	let artist = $state<ArtistPage | null>(null);
	let following = $state(false);
	$effect(() => {
		const id = artistId;
		artist = null;
		if (sp.panel !== 'np' || !id || api.isLocalId(id)) return;
		let live = true;
		artistPage(id).then((a) => {
			if (!live) return;
			artist = a;
			following = !!a?.subscribed;
		});
		return () => (live = false);
	});
	async function toggleFollow() {
		if (!artist || !artistId) return;
		const want = !following;
		following = want;
		try {
			await api.subscribe(artist.channelId, want);
			const item: BrowseItem = { kind: 'artist', id: artistId, title: artist.name ?? '', thumbnail: artist.avatar ?? artist.thumbnail };
			noteLibrary(item, want);
		} catch (e) {
			following = !want;
			toast.error(String(e));
		}
	}

	const next = $derived(playback.queue.items[playback.queue.currentIndex + 1] ?? null);
	const context = $derived(playback.queue.sourceName || now?.title || '');
</script>

{#snippet head(title: string, extra?: boolean)}
	<div class="sticky top-0 z-10 flex h-16 shrink-0 items-center gap-2 px-4 {canvasShown && sp.panel === 'np' ? '' : 'bg-[#121212]'}">
		<h2 class="min-w-0 flex-1 truncate text-base font-bold text-white">{title}</h2>
		{#if extra}
			<button
				class="flex size-8 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] transition hover:bg-[#1f1f1f] hover:text-white"
				onclick={() => (np.open = true)}
				aria-label={t('spotify.open_full_view')}
				title={t('spotify.open_full_view')}
			>
				<HugeiconsIcon icon={ArrowExpand01Icon} class="h-4 w-4" />
			</button>
		{/if}
		<button
			class="flex size-8 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] transition hover:bg-[#1f1f1f] hover:text-white"
			onclick={() => setPanel(null)}
			aria-label={t('spotify.close_panel')}
			title={t('spotify.close_panel')}
		>
			<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
		</button>
	</div>
{/snippet}

<!-- The resizer's box, as Your Library's (SpLibrary): the handle sits in the gutter on the left.
     Opening and closing slide its width (and the gutter) in and out; the panel inside keeps its own
     width meanwhile, so nothing in it reflows. -->
<div
	class="relative ml-2 flex h-full shrink-0 justify-end"
	style:width="{sp.panelWidth}px"
	transition:slideWidth
>
<SpResizer
	edge="start"
	value={sp.panelWidth}
	min={PANEL_MIN}
	max={PANEL_MAX}
	label={t('spotify.resize_panel')}
	onresize={resizePanel}
/>
<aside
	data-sp-panel
	class="relative grid h-full shrink-0 grid-cols-1 grid-rows-1 overflow-hidden rounded-lg bg-[#121212] text-[#b3b3b3]"
	style:width="{sp.panelWidth}px"
	aria-label={sp.panel === 'queue'
		? t('queue.title')
		: sp.panel === 'comments'
			? t('comments.title')
			: sp.panel === 'lyrics'
				? t('spotify.lyrics_title')
				: t('spotify.now_playing_view')}
>
	{#key sp.panel}
	<!-- Each view rises into the panel on the ease iOS settles a sheet with. The one it replaces
	     goes at once and the new one starts part-way visible, so the panel is never empty between
	     the two (a fade out under a fade in left it blank for a beat). -->
	<div
		class="col-start-1 row-start-1 flex min-h-0 flex-col"
		in:fly={{ y: 12, opacity: 0.4, duration: 320, easing: quintOut }}
	>
	{#if sp.panel === 'queue'}
		{@render head(t('queue.title'))}
		<QueueList />
	{:else if sp.panel === 'comments'}
		{@render head(t('comments.title'))}
		<CommentsView />
	{:else if sp.panel === 'lyrics' && now}
		<!-- The lyrics in the panel, on their own background, the same as over the page. -->
		{@const paint = lyricsPaint(tint)}
		<div
			class="flex min-h-0 flex-1 flex-col"
			style:background={paint.background}
			style:--foreground={paint.text}
			style:--muted-foreground={paint.dim}
			style:color={paint.text}
		>
			<div class="flex h-16 shrink-0 items-center gap-2 px-4">
				<h2 class="min-w-0 flex-1 truncate text-base font-bold">{t('spotify.lyrics_title')}</h2>
				<SpLyricsStyle />
				<button
					class="flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/30 transition-colors duration-150 hover:bg-black/50"
					onclick={() => (sp.lyrics = 'full')}
					aria-label={t('spotify.fullscreen')}
					title={t('spotify.fullscreen')}
				>
					<HugeiconsIcon icon={FullScreenIcon} class="h-4 w-4" />
				</button>
				<button
					class="flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/30 transition-colors duration-150 hover:bg-black/50"
					onclick={() => setPanel('np')}
					aria-label={t('spotify.close_panel')}
					title={t('spotify.close_panel')}
				>
					<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
				</button>
			</div>
			<div class="flex min-h-0 flex-1 flex-col"><LyricsView /></div>
		</div>
	{:else if now}
		<div class="relative min-h-0 flex-1 overflow-y-auto">
			{#if canvasUrl}
				<!-- The Canvas fills the panel's head, faded into it at both ends as Spotify does. -->
				<div class="pointer-events-none absolute inset-x-0 top-0 h-[min(46rem,85%)] overflow-hidden">
					<video
						src={canvasUrl}
						muted
						loop
						playsinline
						autoplay
						{@attach followPlayback}
						onloadeddata={() => (canvasReady = true)}
						onerror={canvasFailed}
						class="h-full w-full object-cover transition-opacity duration-700 {canvasShown ? 'opacity-100' : 'opacity-0'}"
					></video>
					<div class="absolute inset-0 bg-[linear-gradient(rgb(13_13_13/0.85)_0%,transparent_30%,transparent_55%,#121212_100%)]"></div>
				</div>
			{/if}
			{@render head(context, true)}
			<div class="relative flex flex-col gap-4 px-4 pb-4">
				{#if canvasShown}
					<div class="h-[min(32rem,60vh)]"></div>
				{:else}
					<div class="relative aspect-square w-full overflow-hidden rounded-lg bg-[#282828]">
						{#if now.thumbnail}
							<img src={thumb(now.thumbnail, 720)} alt="" class="h-full w-full object-cover" />
						{:else}
							<LogoMark class="absolute inset-0 m-auto size-1/2 text-white/20" />
						{/if}
					</div>
				{/if}
				<div class="flex items-center gap-3">
					<div class="min-w-0 flex-1">
						<!-- Up to three lines, then an ellipsis: a long title reads whole more often than it is cut. -->
						<p class="line-clamp-3 break-words text-2xl font-bold leading-tight tracking-tight text-white">{now.title}</p>
						<ArtistLine runs={now.artistRuns} text={now.artists} class="block truncate text-base text-[#b3b3b3]" />
					</div>
					{#if !api.isLocalId(now.videoId)}
						<button
							class="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition {liked
								? 'text-primary'
								: 'text-[#b3b3b3] hover:text-white'}"
							onclick={() => toggleNowPlayingRating()}
							aria-label={t('common.like')}
							aria-pressed={liked}
						>
							<HugeiconsIcon icon={PlusSignCircleIcon} altIcon={CheckmarkCircle02Icon} showAlt={liked} class="h-6 w-6" />
						</button>
					{/if}
				</div>

				{#if canSwitch()}
					<!-- A song with a music video: the full player view is where it plays. -->
					<button
						class="flex h-8 cursor-pointer items-center gap-2 self-start rounded-full border border-[#7c7c7c] px-4 text-sm font-bold text-white transition-colors duration-150 hover:border-white"
						onclick={() => {
							const toVideo = !videoSide();
							pickVersion(toVideo);
							if (toVideo) np.open = true;
						}}
					>
						<HugeiconsIcon icon={Video01Icon} altIcon={VideoOffIcon} showAlt={videoSide()} class="h-4 w-4" />
						{videoSide() ? t('spotify.switch_to_audio') : t('spotify.switch_to_video')}
					</button>
				{/if}

				<SpLyricsPreview {tint} onopen={() => (sp.lyrics = 'page')} />

				{#if artist}
					<section class="overflow-hidden rounded-lg bg-[#1f1f1f]">
						<button
							class="relative block h-64 w-full cursor-pointer bg-cover bg-center text-left"
							style:background-image={artist.thumbnail || artist.avatar
								? `linear-gradient(rgba(0,0,0,.5) 0%, rgba(0,0,0,0) 50%), url("${thumb(artist.thumbnail ?? artist.avatar, 720)}")`
								: undefined}
							onclick={() => artistId && goto(`/artist/${encodeURIComponent(artistId)}`)}
						>
							<h3 class="absolute left-4 top-4 text-base font-bold text-white">{t('spotify.about_artist')}</h3>
						</button>
						<div class="flex flex-col gap-2 p-4">
							<div class="flex items-center justify-between gap-3">
								<div class="min-w-0">
									<a href="/artist/{encodeURIComponent(artistId ?? '')}" class="block truncate text-base font-bold text-white hover:underline">{artist.name}</a>
									{#if artist.monthlyListeners}
										<p class="text-base text-[#b3b3b3]">{artist.monthlyListeners}</p>
									{:else if artist.subscribers}
										<p class="text-base text-[#b3b3b3]">{artist.subscribers}</p>
									{/if}
								</div>
								<button
									class="h-8 shrink-0 cursor-pointer rounded-full border border-[#7c7c7c] px-4 text-sm font-bold text-white transition hover:border-white"
									onclick={toggleFollow}
									aria-pressed={following}
								>
									{following ? t('spotify.following') : t('spotify.follow')}
								</button>
							</div>
							{#if artist.description}
								<p class="line-clamp-3 text-sm text-[#b3b3b3]">{artist.description}</p>
							{/if}
						</div>
					</section>
				{/if}

				{#if next}
					<section class="flex flex-col gap-3 rounded-lg bg-[#1f1f1f] p-4">
						<div class="flex items-center justify-between">
							<h3 class="text-base font-bold text-white">{t('spotify.next_in_queue')}</h3>
							<button
								class="cursor-pointer text-sm font-bold text-[#b3b3b3] hover:text-white"
								onclick={() => setPanel('queue')}
							>
								{t('spotify.open_queue')}
							</button>
						</div>
						<button
							class="-mx-2 flex cursor-pointer items-center gap-3 rounded-[4px] p-2 text-left hover:bg-white/10"
							onclick={() => api.playIndex(playback.queue.currentIndex + 1)}
						>
							<div class="size-12 shrink-0 overflow-hidden rounded-[4px] bg-[#282828]">
								{#if next.thumbnail}<img src={thumb(next.thumbnail, 96)} alt="" class="h-full w-full object-cover" />{/if}
							</div>
							<div class="min-w-0">
								<p class="truncate text-base text-white">{next.title}</p>
								<p class="truncate text-sm text-[#b3b3b3]">{next.artists}</p>
							</div>
						</button>
					</section>
				{/if}

				{#if !api.isLocalId(now.videoId)}
					<!-- The song's YouTube comments, where Spotify keeps its Credits card. -->
					<section class="flex flex-col gap-3 rounded-lg bg-[#1f1f1f] p-4">
						<div class="flex items-center justify-between gap-3">
							<h3 class="text-base font-bold text-white">{t('spotify.comments_card')}</h3>
							<button
								class="shrink-0 cursor-pointer text-sm font-bold text-[#b3b3b3] hover:text-white"
								onclick={() => setPanel('comments')}
							>
								{t('spotify.open_comments')}
							</button>
						</div>
						<p class="text-sm text-[#b3b3b3]">{t('spotify.comments_card_hint')}</p>
					</section>
				{/if}
			</div>
		</div>
	{/if}
	</div>
	{/key}
</aside>
</div>
