<script lang="ts">
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		ShuffleIcon,
		Radio02Icon,
		Add01Icon,
		Tick02Icon,
		MoreVerticalIcon,
		DashboardSquare02Icon,
		Share08Icon,
		UserBlock01Icon,
		BookmarkAdd02Icon,
		BookmarkCheck02Icon,
		ArrowRight01Icon,
		MoreHorizontalIcon
	} from '@hugeicons/core-free-icons';
	import LimusicLoader from '$lib/components/LimusicLoader.svelte';
	import TrackRow from '$lib/components/TrackRow.svelte';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import Shelf from '$lib/components/Shelf.svelte';
	import SpStickyBar from '$lib/components/spotify/SpStickyBar.svelte';
	import SpEntityHeader from '$lib/components/spotify/SpEntityHeader.svelte';
	import SpPlayButton from '$lib/components/spotify/SpPlayButton.svelte';
	import SpShelf from '$lib/components/spotify/SpShelf.svelte';
	import { spotifyMode } from '$lib/spotify.svelte';
	import { thumb } from '$lib/thumb';
	import * as api from '$lib/api';
	import type { ArtistPage, BrowseItem, PlaylistPage } from '$lib/api';
	import {
		addPick,
		blockArtist,
		openShare,
		auth,
		isSaved,
		playback,
		openAddToPlaylist,
		playFrom,
		startRadio,
		toast,
		noteLibrary,
		toggleSaved
	} from '$lib/player.svelte';
	import { getCached, putCached } from '$lib/pagecache';
	import { anchorMenu, fitMenu, NO_ANCHOR } from '$lib/menu';
	import { t } from '$lib/i18n.svelte';

	let artist = $state<ArtistPage | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	let expanded = $state(false);
	let subscribed = $state(false);
	let subBusy = $state(false);
	let shuffleBusy = $state(false);
	let appearsOn = $state<BrowseItem[]>([]);

	const id = $derived(page.params.id ?? '');
	const nowId = $derived(playback.now?.videoId);
	// Saved to the library on this machine (the signed-out counterpart of subscribing).
	const savedHere = $derived(isSaved(id));

	// Spotify mode: the colour the header took from the banner (the scrolled bar paints with it),
	// the big play button that bar watches, and whether Popular shows ten rows instead of five.
	let spColor = $state<string | null>(null);
	let spPlayEl = $state<HTMLElement | null>(null);
	let popularOpen = $state(false);
	const listeners = $derived(artist?.monthlyListeners || artist?.subscribers);
	// The queue is this artist's when it came from the top songs: the whole playlist (shuffle passes
	// its id) or the rows on this page (no id, so it goes by the name `playFrom` gave it).
	const fromHere = $derived.by(() => {
		const q = playback.queue;
		if (!artist || !q.items[q.currentIndex]) return false;
		if (artist.topSongsId && q.sourceId === artist.topSongsId) return true;
		return !q.sourceId && !!artist.name && q.sourceName === artist.name;
	});
	const spPlaying = $derived(fromHere && !playback.paused);

	// The big green button: pause or resume while the artist is playing, else the top songs from the
	// top. An artist with none gets their radio, the closest thing to "play this artist".
	function spPlay() {
		if (!artist) return;
		if (fromHere) return void api.togglePause();
		if (artist.topSongs.length) playFrom(asItem(), artist.topSongs, 0);
		else startRadio('artist', id, artist.name);
	}

	async function load(cid: string) {
		const key = `artist:${cid}`;
		const hit = getCached<ArtistPage>(key);
		if (hit) {
			artist = hit;
			subscribed = hit.subscribed;
			loading = false;
		} else {
			loading = true;
			artist = null;
		}
		error = null;
		expanded = false;
		popularOpen = false;
		appearsOn = getCached<BrowseItem[]>(`appears:${cid}`) ?? [];
		try {
			const fresh = await api.getArtist(cid);
			if (cid !== id) return; // superseded by navigation — drop the stale response
			artist = fresh;
			subscribed = fresh.subscribed;
			putCached(key, fresh);
			if (!appearsOn.length) loadAppearsOn(cid, fresh);
		} catch (e) {
			if (cid !== id) return;
			if (!hit) error = String(e);
		} finally {
			if (cid === id) loading = false;
		}
	}

	// Fetched after the page paints: it costs a second browse. Releases already on the artist's own
	// shelves (a single they co-lead) are dropped. A failure just leaves the shelf off.
	async function loadAppearsOn(cid: string, a: ArtistPage) {
		if (!a.topSongsId) return;
		try {
			const own = new Set(a.sections.flatMap((s) => s.items.map((i) => i.id)));
			const items = await api.getArtistAppearsOn(cid, a.topSongsId);
			if (cid !== id) return;
			appearsOn = items.filter((i) => !own.has(i.id));
			putCached(`appears:${cid}`, appearsOn);
		} catch {}
	}

	$effect(() => {
		if (id) load(id);
	});

	// ⋯ options menu, positioned `fixed` at the button so it isn't clipped (matches the album page).
	let menuOpen = $state(false);
	let anchor = $state(NO_ANCHOR);

	function openMenu(e: MouseEvent) {
		anchor = anchorMenu(e);
		menuOpen = true;
	}

	// This artist as a card, for the sidebar's last-played sort and the Shortcuts grid.
	const asItem = (): BrowseItem => ({
		kind: 'artist',
		id,
		title: artist?.name ?? t('common.artist_singular'),
		subtitle: artist?.subscribers,
		// Cards elsewhere carry the round avatar; the banner is only the fallback.
		thumbnail: artist?.avatar ?? artist?.thumbnail
	});

	// Shuffles the whole top-songs playlist (what "See all" opens), not just the 5 rows on this
	// page. The backend walks the continuation in the background, so playback starts immediately
	// on the first ~100. Artists without that playlist fall back to the visible rows.
	async function shuffle() {
		if (!artist || shuffleBusy) return;
		const pid = artist.topSongsId;
		if (pid) {
			const cid = id;
			shuffleBusy = true;
			try {
				const key = `playlist:${pid}`;
				const pl = getCached<PlaylistPage>(key) ?? (await api.getPlaylist(pid));
				if (cid !== id) return; // navigated away mid-fetch
				putCached(key, pl);
				if (pl.items.length) {
					playFrom(asItem(), pl.items, null, pid, true, pl.continuation);
					return;
				}
			} catch (e) {
				toast.error(String(e));
				return;
			} finally {
				shuffleBusy = false;
			}
		}
		if (artist.topSongs.length) playFrom(asItem(), artist.topSongs, null, undefined, true);
	}

	async function toggleSub() {
		if (!artist || subBusy) return;
		// Everything below the await names the artist this click was about, not whoever the page is
		// showing by the time YouTube answers (same guard as `shuffle`).
		const who = artist;
		const cid = id;
		const item = asItem();
		const next = !subscribed;
		subBusy = true;
		subscribed = next; // optimistic
		try {
			await api.subscribe(who.channelId, next);
			putCached(`artist:${cid}`, { ...who, subscribed: next }); // keep the cache truthful
			if (cid === id) subscribed = next; // left and came back: `load` repainted the old answer
			noteLibrary(item, next); // so every card's menu agrees the artist is in the library
			toast.success(
				next ? t('toasts.subscribed', { name: who.name ?? '' }) : t('toasts.unsubscribed')
			);
		} catch (e) {
			if (cid === id) subscribed = !next; // revert, unless we've since left that artist
			toast.error(String(e));
		} finally {
			subBusy = false;
		}
	}

	function showMore(section: { title: string; moreBrowseId?: string; moreParams?: string }) {
		const q = new URLSearchParams({ id: section.moreBrowseId!, title: section.title });
		if (section.moreParams) q.set('params', section.moreParams);
		goto(`/list?${q.toString()}`);
	}
</script>

{#if loading}
	<div class="flex h-full items-center justify-center"><LimusicLoader /></div>
{:else if error}
	<div class="p-6"><ErrorState message={error} onRetry={() => load(id)} /></div>
{:else if artist && spotifyMode.on}
	{@render spotifyPage(artist)}
{:else if artist}
	<!-- Hero -->
	<div class="content-in relative flex min-h-[45vh] flex-col justify-end overflow-hidden">
		{#if artist.thumbnail}
			<img src={artist.thumbnail} alt="" class="absolute inset-0 h-full w-full object-cover" />
		{/if}
		<div
			class="absolute inset-0 bg-gradient-to-t from-background via-background/60 to-background/10"
		></div>
		<div class="relative max-w-3xl p-8">
			<h1 class="font-heading text-5xl font-bold tracking-tight drop-shadow-lg">{artist.name}</h1>
			{#if artist.subscribers || artist.monthlyListeners}
				<p class="mt-2 text-sm text-muted-foreground">
					{#if artist.subscribers}{artist.subscribers}{/if}
					{#if artist.subscribers && artist.monthlyListeners}<br />{/if}
					{#if artist.monthlyListeners}{artist.monthlyListeners}{/if}
				</p>
			{/if}
			{#if artist.description}
				<p class="mt-3 max-w-2xl text-sm text-foreground/80 {expanded ? '' : 'line-clamp-2'}">
					{artist.description}
				</p>
				<button
					class="mt-1 text-xs font-semibold uppercase text-muted-foreground hover:text-foreground"
					onclick={() => (expanded = !expanded)}
				>
					{expanded ? t('common.less') : t('common.more')}
				</button>
			{/if}
			<div class="mt-5 flex items-center gap-3">
				<button
					class="flex items-center gap-2 rounded-full bg-foreground px-5 py-2.5 text-sm font-semibold text-background transition hover:opacity-90 disabled:opacity-50"
					onclick={shuffle}
					disabled={!artist.topSongs.length || shuffleBusy}
				>
					<HugeiconsIcon icon={ShuffleIcon} class="h-4 w-4" /> {t('common.shuffle')}
				</button>
				<!-- The deep counterpart to Shuffle above: that one is the finite top-songs playlist,
				     this one asks YouTube for the artist's own endless mix. -->
				<button
					class="flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition hover:bg-accent/10"
					onclick={() => startRadio('artist', id, artist?.name)}
				>
					<HugeiconsIcon icon={Radio02Icon} class="h-4 w-4" /> {t('common.radio')}
				</button>
				<!-- Subscribing is a YouTube write action. Signed out, the same slot saves the artist to
				     the local library instead of offering a button that can only fail. -->
				{#if auth.account?.signedIn}
					<button
						class="flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition hover:bg-accent/10 disabled:opacity-60 {subscribed
							? 'border-primary text-primary'
							: ''}"
						onclick={toggleSub}
						disabled={subBusy}
					>
						<HugeiconsIcon icon={Add01Icon} altIcon={Tick02Icon} showAlt={subscribed} class="h-4 w-4" />
						{subscribed ? t('artist.subscribed') : t('artist.subscribe')}
					</button>
				{:else}
					<button
						class="flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition hover:bg-accent/10 {savedHere
							? 'border-primary text-primary'
							: ''}"
						onclick={() =>
							toast.success(
								toggleSaved(asItem()) ? t('library.in_library') : t('common.remove')
							)}
					>
						<HugeiconsIcon
							icon={BookmarkAdd02Icon}
							altIcon={BookmarkCheck02Icon}
							showAlt={savedHere}
							class="h-4 w-4"
						/>
						{savedHere ? t('library.in_library') : t('library.save_to_library')}
					</button>
				{/if}
				<button
					class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border text-muted-foreground transition hover:bg-accent/10 hover:text-foreground"
					onclick={openMenu}
					aria-label={t('common.more')}
				>
					<HugeiconsIcon icon={MoreVerticalIcon} class="h-5 w-5" />
				</button>
			</div>
		</div>
	</div>

	<div class="content-in flex flex-col gap-8 p-6">
		{#if artist.topSongs.length}
			<section>
				<!-- Same header shape as Shelf: title and "See all" both navigate. -->
				<div class="mb-3 flex items-baseline justify-between gap-3">
					{#if artist.topSongsId}
						<button
							class="min-w-0 cursor-pointer text-left hover:underline"
							onclick={() => goto(`/playlist/${artist!.topSongsId}`)}
							title={t('common.see_all')}
						>
							<h2 class="truncate font-heading text-xl font-bold">{t('artist.top_songs')}</h2>
						</button>
						<button
							class="flex shrink-0 cursor-pointer items-center gap-0.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
							onclick={() => goto(`/playlist/${artist!.topSongsId}`)}
						>
							{t('common.see_all')}
							<HugeiconsIcon icon={ArrowRight01Icon} class="h-3.5 w-3.5" />
						</button>
					{:else}
						<h2 class="truncate font-heading text-xl font-bold">{t('artist.top_songs')}</h2>
					{/if}
				</div>
				{#each artist.topSongs as song, i (song.video_id + i)}
					<TrackRow
						{song}
						showPlayCount
						active={song.video_id === nowId}
						onplay={() => playFrom(asItem(), artist!.topSongs, i)}
						onAdd={() => openAddToPlaylist(song)}
					/>
				{/each}
			</section>
		{/if}

		{#each artist.sections as section, i (i + ':' + section.title)}
			<Shelf
				title={section.title}
				items={section.items}
				onMore={section.moreBrowseId ? () => showMore(section) : undefined}
			/>
		{/each}

		{#if appearsOn.length}
			<Shelf title={t('artist.appears_on')} items={appearsOn} />
		{/if}
	</div>
{/if}

{#if menuOpen}
	<button
		class="fixed inset-0 z-40 cursor-default"
		onclick={() => (menuOpen = false)}
		oncontextmenu={(e) => {
			e.preventDefault();
			menuOpen = false;
		}}
		aria-label={t('common.close')}
	></button>
	<div
		class="fixed z-50 min-w-52 animate-in rounded-lg border bg-popover p-1 text-popover-foreground shadow-xl duration-150 fade-in-0 zoom-in-95"
		style={anchor.style}
		{@attach fitMenu(anchor)}
	>
		<!-- Spotify mode has no Radio button in its action bar, so the artist's mix lives here. -->
		{#if spotifyMode.on}
			<button
				class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
				onclick={() => {
					menuOpen = false;
					startRadio('artist', id, artist?.name);
				}}
			>
				<HugeiconsIcon icon={Radio02Icon} class="h-4 w-4" /> {t('common.radio')}
			</button>
		{/if}
		<button
			class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
			onclick={() => {
				menuOpen = false;
				addPick(asItem());
			}}
		>
			<HugeiconsIcon icon={DashboardSquare02Icon} class="h-4 w-4" /> {t('home.add_shortcut')}
		</button>
		<button
			class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
			onclick={() => {
				menuOpen = false;
				openShare(asItem());
			}}
		>
			<HugeiconsIcon icon={Share08Icon} class="h-4 w-4" /> {t('player.share')}
		</button>
		{#if artist?.name}
			<button
				class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
				onclick={() => {
					menuOpen = false;
					blockArtist(id, artist!.name!);
				}}
			>
				<HugeiconsIcon icon={UserBlock01Icon} class="h-4 w-4" /> {t('player.block_artist')}
			</button>
		{/if}
	</div>
{/if}

<!-- Spotify mode: the banner with the name over it, the action bar and Popular on the banner's
     colour, then a shelf per carousel and the About card. Every action is the regular page's. -->
{#snippet spListeners()}{listeners}{/snippet}

{#snippet spotifyPage(a: ArtistPage)}
	{@const songs = a.topSongs.slice(0, popularOpen ? 10 : 5)}
	<div class="content-in pb-8">
		<SpStickyBar
			title={a.name ?? ''}
			color={spColor}
			sentinel={spPlayEl}
			playing={spPlaying}
			playLabel={spPlaying ? t('player.pause') : t('a11y.play_item', { title: a.name ?? '' })}
			onplay={spPlay}
		/>
		<SpEntityHeader
			variant="banner"
			title={a.name ?? ''}
			image={a.thumbnail ?? a.avatar}
			meta={listeners ? spListeners : undefined}
			bind:color={spColor}
		>
			<div class="flex items-center gap-6 p-6">
				<div bind:this={spPlayEl}>
					<SpPlayButton
						size="lg"
						playing={spPlaying}
						label={spPlaying ? t('player.pause') : t('a11y.play_item', { title: a.name ?? '' })}
						onclick={spPlay}
					/>
				</div>
				<button
					class="flex size-8 cursor-pointer items-center justify-center text-[#b3b3b3] transition-[transform,color] duration-100 hover:text-white disabled:cursor-default disabled:opacity-50"
					onclick={shuffle}
					disabled={!a.topSongs.length || shuffleBusy}
					aria-label={t('common.shuffle')}
					title={t('common.shuffle')}
				>
					{#if shuffleBusy}
						<LimusicLoader class="h-6 w-6" />
					{:else}
						<HugeiconsIcon icon={ShuffleIcon} class="h-7 w-7" />
					{/if}
				</button>
				<!-- Following is subscribing when signed in, saving to the library on this machine when
				     not: the same two paths as the regular page's button. -->
				{#if auth.account?.signedIn}
					<button
						class="h-8 shrink-0 cursor-pointer rounded-full border border-[#7c7c7c] px-4 text-sm font-bold text-white transition-[transform,border-color] duration-100 hover:border-white disabled:opacity-60"
						onclick={toggleSub}
						disabled={subBusy}
					>
						{subscribed ? t('spotify.following') : t('spotify.follow')}
					</button>
				{:else}
					<button
						class="h-8 shrink-0 cursor-pointer rounded-full border border-[#7c7c7c] px-4 text-sm font-bold text-white transition-[transform,border-color] duration-100 hover:border-white"
						onclick={() =>
							toast.success(toggleSaved(asItem()) ? t('library.in_library') : t('common.remove'))}
					>
						{savedHere ? t('spotify.following') : t('spotify.follow')}
					</button>
				{/if}
				<button
					class="flex size-8 cursor-pointer items-center justify-center text-[#b3b3b3] transition-[transform,color] duration-100 hover:text-white"
					onclick={openMenu}
					aria-label={t('common.more')}
					title={t('common.more')}
				>
					<HugeiconsIcon icon={MoreHorizontalIcon} class="h-7 w-7" />
				</button>
			</div>

			{#if songs.length}
				<section class="px-6">
					<h2 class="mb-4 text-2xl font-bold tracking-[-0.01em] text-white">
						<!-- The heading opens the whole top-songs playlist, the regular page's "See all". -->
						{#if a.topSongsId}
							<button class="cursor-pointer hover:underline" onclick={() => goto(`/playlist/${a.topSongsId}`)}>
								{t('spotify.artist.popular')}
							</button>
						{:else}
							{t('spotify.artist.popular')}
						{/if}
					</h2>
					{#each songs as song, i (song.video_id + i)}
						<TrackRow
							{song}
							index={i}
							showPlayCount
							active={song.video_id === nowId}
							onplay={() => playFrom(asItem(), a.topSongs, i)}
							onAdd={() => openAddToPlaylist(song)}
						/>
					{/each}
					<!-- Five rows open up to ten; with only five, "See more" is the full playlist. -->
					{#if a.topSongs.length > 5}
						<button
							class="mt-4 cursor-pointer text-sm font-bold text-[#b3b3b3] hover:text-white"
							onclick={() => (popularOpen = !popularOpen)}
						>
							{popularOpen ? t('spotify.artist.show_less') : t('spotify.artist.see_more')}
						</button>
					{:else if a.topSongsId}
						<button
							class="mt-4 cursor-pointer text-sm font-bold text-[#b3b3b3] hover:text-white"
							onclick={() => goto(`/playlist/${a.topSongsId}`)}
						>
							{t('spotify.artist.see_more')}
						</button>
					{/if}
				</section>
			{/if}
		</SpEntityHeader>

		<div class="mt-6 flex flex-col gap-6 px-6">
			{#each a.sections as section, i (i + ':' + section.title)}
				<SpShelf
					title={section.title}
					items={section.items}
					onMore={section.moreBrowseId ? () => showMore(section) : undefined}
				/>
			{/each}

			{#if appearsOn.length}
				<SpShelf title={t('artist.appears_on')} items={appearsOn} />
			{/if}

			{#if a.description}
				{@const image = a.thumbnail ?? a.avatar}
				<section class="flex flex-col gap-4">
					<h2 class="text-2xl font-bold tracking-[-0.01em] text-white">{t('spotify.artist.about')}</h2>
					<div class="relative max-w-[42rem] overflow-hidden rounded-lg bg-[#282828]">
						{#if image}
							<img
								src={thumb(image, 1200)}
								alt=""
								class="absolute inset-0 h-full w-full object-cover object-[50%_25%]"
								loading="lazy"
							/>
						{/if}
						<div class="absolute inset-0 bg-[linear-gradient(rgb(0_0_0/0.25),rgb(0_0_0/0.8))]"></div>
						<div class="relative flex min-h-[20rem] flex-col justify-end gap-3 p-6 text-white sm:p-10">
							{#if listeners}<p class="text-base font-bold">{listeners}</p>{/if}
							<p class="text-base text-white/90 {expanded ? '' : 'line-clamp-3'}">{a.description}</p>
							<button
								class="cursor-pointer self-start text-sm font-bold hover:underline"
								onclick={() => (expanded = !expanded)}
							>
								{expanded ? t('spotify.artist.show_less') : t('common.show_more')}
							</button>
						</div>
					</div>
				</section>
			{/if}
		</div>
	</div>
{/snippet}
