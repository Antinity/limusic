<script module lang="ts">
	// Survive remounts (module scope), so coming back to /search, from a result you clicked or from
	// the sidebar, shows the last search on the tab it was on instead of a blank page. The results
	// themselves come back from the page cache, so the rerun paints instantly and just revalidates.
	type Cat = 'all' | 'songs' | 'videos' | 'albums' | 'artists' | 'playlists';
	let lastQuery = '';
	let lastCat: Cat = 'all';
</script>

<script lang="ts">
	import { untrack } from 'svelte';
	import { page } from '$app/state';
	import { afterNavigate, goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		Cancel01Icon,
		Clock01Icon,
		GuitarIcon,
		MusicNote01Icon,
		Search01Icon,
		SmileIcon,
		SparklesIcon,
		StarAward02Icon,
		Video01Icon
	} from '@hugeicons/core-free-icons';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import MediaCard from '$lib/components/MediaCard.svelte';
	import MediaCardSkeleton from '$lib/components/MediaCardSkeleton.svelte';
	import SearchSuggest from '$lib/components/SearchSuggest.svelte';
	import SectionHeading from '$lib/components/SectionHeading.svelte';
	import Shelf from '$lib/components/Shelf.svelte';
	import TopResult from '$lib/components/TopResult.svelte';
	import TrackRow from '$lib/components/TrackRow.svelte';
	import TrackRowSkeleton from '$lib/components/TrackRowSkeleton.svelte';
	import TrackSelectionBar from '$lib/components/TrackSelectionBar.svelte';
	import TrackSelectButton from '$lib/components/TrackSelectButton.svelte';
	import ExplicitIcon from '$lib/components/ExplicitIcon.svelte';
	import LogoMark from '$lib/components/LogoMark.svelte';
	import SpCard from '$lib/components/spotify/SpCard.svelte';
	import SpPlayButton from '$lib/components/spotify/SpPlayButton.svelte';
	import SpShelf from '$lib/components/spotify/SpShelf.svelte';
	import { spotifyMode } from '$lib/spotify.svelte';
	import { trackSelection, type TrackSelection } from '$lib/selection.svelte';
	import * as api from '$lib/api';
	import type { BrowseItem, Mood, MoodSection, SearchResults, SongItem } from '$lib/api';
	import { getCached, putCached } from '$lib/pagecache';
	import {
		auth,
		clearSearches,
		forgetSearch,
		noteSearch,
		openAddToPlaylist,
		personal,
		playSong,
		playback,
		startRadio
	} from '$lib/player.svelte';
	import { asSong, openItem, playItem } from '$lib/browse';
	import { appIcon } from '$lib/appicon.svelte';
	import { thumb } from '$lib/thumb';
	import { currentLocale, t } from '$lib/i18n.svelte';

	type Cached = { res: SearchResults; songs: SongItem[]; videos: SongItem[] };
	type CardCat = 'albums' | 'artists' | 'playlists';

	let query = $state(lastQuery);
	let res = $state<SearchResults | null>(null);
	// The Songs list comes from the songs-filtered search, not from `res.songs`: an unfiltered
	// response gives a song row either its artist or its length, never both, so those rows land
	// duration-less. The filtered endpoint returns "Artist • Album • 3:58" on every row.
	let songs = $state<SongItem[]>([]);
	// Videos have no unfiltered fallback: the mixed response's video rows are the ones YouTube
	// already folded into `res.songs`, so an empty list here just hides the section and its chip.
	let videos = $state<SongItem[]>([]);
	let searched = $state('');
	let searching = $state(false);
	let error = $state<string | null>(null);
	let cat = $state<Cat>(lastCat);

	// The query of the most recent runSearch call, so an older in-flight one can't clobber it.
	let latest = '';

	// Spotify mode's titlebar field searches as you type, so a query typed there only counts, in
	// recent searches and in the account's YouTube history (#203), once the user commits to it: Enter,
	// or a click on one of its results. `uncommitted` is the query on screen that ran unrecorded, and
	// `submitted` what Enter sent, so the navigation it causes isn't taken for more typing.
	let uncommitted = '';
	let submitted: string | null = null;

	async function runSearch(record = true) {
		if (!query.trim()) return;
		const q = query;
		latest = q;
		lastQuery = q;
		uncommitted = record ? '' : q;
		if (record) noteSearch(q);
		const key = `search:${q}`;
		const hit = getCached<Cached>(key);
		if (hit) {
			res = hit.res;
			songs = hit.songs;
			videos = hit.videos;
			searched = q;
			searching = false;
		} else {
			searching = true;
		}
		error = null;
		try {
			// In parallel, and the filtered one may fail on its own: the list falls back to the
			// unfiltered rows rather than the whole search erroring out.
			const [fresh, freshSongs, freshVideos] = await Promise.all([
				// The one search the user actually asked for, so this is the one that goes to
				// YouTube signed in and lands in their search history (#203).
				api.searchAll(q, record),
				// Not recorded: the unfiltered search above already wrote this query to the
				// account's history, and recording it twice is two entries for one search.
				api.search(q, false).catch(() => [] as SongItem[]),
				api.searchVideos(q).catch(() => [] as SongItem[])
			]);
			if (latest !== q) return; // a newer search superseded this one
			res = fresh;
			songs = freshSongs;
			videos = freshVideos;
			searched = q;
			putCached(key, { res: fresh, songs: freshSongs, videos: freshVideos });
		} catch (e) {
			if (latest !== q) return;
			if (!hit) error = String(e);
		} finally {
			if (latest === q) searching = false;
		}
	}

	/** The search on screen ran unrecorded (typed into the titlebar): record it now. The history
	 *  write is a second request, since the first went out anonymous; its rows are already shown. */
	function commit() {
		const q = uncommitted;
		if (!q || q !== latest) return;
		uncommitted = '';
		noteSearch(q);
		api.searchAll(q, true).catch(() => {});
	}

	// Enter in the titlebar field. Its form moves the URL itself; this only notes what was sent, or,
	// when the query on screen is already that one (no navigation follows), commits it here.
	$effect(() => {
		if (!spotifyMode.on) return;
		const onSubmit = (e: SubmitEvent) => {
			const form = e.target;
			if (!(form instanceof HTMLFormElement) || form.id !== 'sp-search-form') return;
			const q = form.querySelector('input')?.value.trim() ?? '';
			if (q && q === latest) commit();
			else submitted = q;
		};
		document.addEventListener('submit', onSubmit);
		return () => document.removeEventListener('submit', onSubmit);
	});

	/** A click or Enter anywhere in the results is using them, which commits the query. */
	function commitOnUse(node: HTMLElement) {
		const onKey = (e: KeyboardEvent) => e.key === 'Enter' && commit();
		node.addEventListener('click', commit, true);
		node.addEventListener('keydown', onKey, true);
		return () => {
			node.removeEventListener('click', commit, true);
			node.removeEventListener('keydown', onKey, true);
		};
	}

	function searchFor(q: string) {
		query = q;
		submitSearch();
	}

	function submitSearch() {
		if (!query.trim()) return;
		const params = new URLSearchParams({ q: query });
		if (cat !== 'all') params.set('cat', cat);
		const href = `/search?${params}`;
		goto(href, { keepFocus: true, replaceState: href === page.url.pathname + page.url.search });
	}

	/** Back to the browse page. `latest` is reset too, so a search still in flight lands nowhere. */
	function clearSearch(input?: HTMLInputElement | null) {
		latest = '';
		lastQuery = '';
		query = '';
		searched = '';
		res = null;
		songs = [];
		videos = [];
		error = null;
		searching = false;
		setCat('all');
		input?.focus();
	}

	// Emptying the field by hand is the same as the X (#647): back to the browse page, not the old
	// results under an empty box. Not in Spotify mode: the field is the titlebar's, and an empty
	// query arrives as a URL, which afterNavigate already clears for.
	$effect(() => {
		if (spotifyMode.on || query || !(res || searching || error)) return;
		untrack(() => {
			clearSearch();
			goto('/search', { keepFocus: true });
		});
	});

	function setCat(c: Cat) {
		cat = lastCat = c;
	}

	// A chip or a "See all": the tab starts at its top, not wherever the click was on the one before.
	// Only from a click: arriving by URL must leave the layout's scroll restore alone.
	let root = $state<HTMLElement | null>(null);
	function pickCat(c: Cat) {
		// `latest`, not `searched`: the chips show while a search is in flight, and `searched` is
		// still the previous query (or empty) until its results land.
		const params = new URLSearchParams({ q: latest });
		if (c !== 'all') params.set('cat', c);
		goto(`/search?${params}`, { keepFocus: true });
		root?.closest('main')?.scrollTo({ top: 0 });
	}

	// The URL owns submitted searches, so Back/Forward restore each query and category.
	// A fresh sidebar visit still opens the last search; Back to an empty search stays empty.
	// In Spotify mode the URL is all there is: no q is the browse page, as the empty titlebar
	// field says, and a q that lands while that field has focus is still being typed (unrecorded)
	// unless Enter sent it.
	afterNavigate(({ type }) => {
		const q = page.url.searchParams.get('q') ?? '';
		const sent = submitted;
		submitted = null;
		if (!q && type !== 'popstate' && lastQuery && !spotifyMode.on) {
			const params = new URLSearchParams({ q: lastQuery });
			if (lastCat !== 'all') params.set('cat', lastCat);
			goto(`/search?${params}`, { replaceState: true, keepFocus: true });
			return;
		}
		if (!q) {
			clearSearch();
			return;
		}
		const c = page.url.searchParams.get('cat');
		setCat(CATS.includes(c as Cat) ? c as Cat : 'all');
		if (latest !== q) {
			const typing =
				spotifyMode.on &&
				q !== sent &&
				!!document.getElementById('sp-search-form')?.contains(document.activeElement);
			query = q;
			runSearch(!typing);
		}
	});

	// --- Albums / Artists / Playlists tabs: a filtered search of their own, fetched on open ----------
	let cards = $state<BrowseItem[]>([]);
	let cardsLoading = $state(false);
	let cardsError = $state<string | null>(null);

	async function loadCards(q: string, c: CardCat) {
		const key = `searchcat:${c}:${q}`;
		const hit = getCached<BrowseItem[]>(key);
		cards = hit ?? [];
		cardsLoading = !hit;
		cardsError = null;
		try {
			const fresh = await api.searchCards(q, c);
			if (q !== searched || c !== cat) return; // the tab or the query moved on
			cards = fresh;
			putCached(key, fresh);
		} catch (e) {
			if (q === searched && c === cat && !hit) cardsError = String(e);
		} finally {
			if (q === searched && c === cat) cardsLoading = false;
		}
	}

	$effect(() => {
		const q = searched;
		const c = cat;
		if (q && (c === 'albums' || c === 'artists' || c === 'playlists')) {
			untrack(() => loadCards(q, c));
		}
	});

	// --- Moods & Genres, the browse page under an empty field ---------------------------------------
	// Keyed by language: YouTube names the tiles in the `hl` it was asked in.
	const moodsKey = () => `moods:${currentLocale.id}`;
	let moods = $state<MoodSection[] | null>(getCached<MoodSection[]>(moodsKey()));
	let moodsAsked = false;
	$effect(() => {
		// Only once the browse page is actually on screen: a return to a search never needs them.
		if (res || searching || moods || moodsAsked) return;
		moodsAsked = true;
		const key = moodsKey();
		api
			.getMoods()
			.then((m) => {
				moods = m;
				putCached(key, m);
			})
			.catch(() => (moods = [])); // the tiles just don't show; recent searches still do
	});

	// Which section is which, by position: the titles are in the user's language, and "For you"
	// only exists signed in. YouTube ends on Moods & moments, then Genres; anything before is ours.
	type MoodKind = 'for-you' | 'moods' | 'genres';
	const moodKind = (i: number, n: number): MoodKind =>
		i === n - 1 ? 'genres' : i === n - 2 ? 'moods' : 'for-you';
	const MOOD_ICON = { 'for-you': StarAward02Icon, moods: SmileIcon, genres: GuitarIcon };

	// Tile covers. localStorage rather than SQLite, like `personal`: only the webview reads them.
	// A category's first playlist changes over weeks, so a stale cover still shows while its
	// replacement is fetched, and a fresh one is never asked for twice.
	const ART_KEY = 'limusic:mood-art';
	const ART_TTL_MS = 7 * 24 * 3600_000;
	type ArtStore = Record<string, { url: string; at: number }>;
	let art = $state<Record<string, string>>({});
	let artAsked = false;

	async function loadArt(sections: MoodSection[]) {
		let store: ArtStore = {};
		try {
			store = JSON.parse(localStorage.getItem(ART_KEY) ?? '{}') ?? {};
		} catch {
			// unreadable or blocked: every cover is a miss this time
		}
		const now = Date.now();
		for (const [p, v] of Object.entries(store)) art[p] = v.url;
		// A section at a time, top first, so the covers on screen land before the ones below.
		for (const sec of sections) {
			const due = sec.items
				.map((m) => m.params)
				.filter((p) => !store[p] || now - store[p].at > ART_TTL_MS);
			if (!due.length) continue;
			try {
				const got = await api.getMoodArt(due);
				for (const [p, url] of Object.entries(got)) {
					art[p] = url;
					store[p] = { url, at: now };
				}
			} catch {
				continue; // offline: the tiles keep their tint, and the next visit asks again
			}
			// Written back without anything past its TTL, so tiles YouTube dropped age out.
			const fresh = Object.fromEntries(
				Object.entries(store).filter(([, v]) => now - v.at <= ART_TTL_MS)
			);
			try {
				localStorage.setItem(ART_KEY, JSON.stringify(fresh));
			} catch {
				// quota or a locked store: covers are decoration
			}
		}
	}

	$effect(() => {
		if (!moods?.length || artAsked) return;
		artAsked = true;
		const sections = moods;
		untrack(() => loadArt(sections));
	});

	function openMood(m: Mood) {
		const q = new URLSearchParams({ id: api.MOODS_CATEGORY_ID, params: m.params, title: m.title });
		goto(`/list?${q.toString()}`);
	}

	// --- Results ----------------------------------------------------------------------------------
	const songRows = $derived(songs.length ? songs : (res?.songs ?? []).map(asSong));
	const top = $derived(res?.top[0]);
	// On "All", Songs shares the row with the top result, and five rows is about its height
	// (Spotify's card is shorter, and it pairs four).
	const songList = $derived(
		cat === 'songs' ? songRows : songRows.slice(0, spotifyMode.on ? 4 : 5)
	);
	const videoList = $derived(cat === 'videos' ? videos : videos.slice(0, 4));
	const selection = trackSelection(
		() => songList,
		() => songList,
		() => `${auth.epoch}:${cat}:${searched}`
	);
	// A second list means a second selection: one shared scope would let a bulk action from the
	// Songs bar act on video rows the user never checked.
	const videoSelection = trackSelection(
		() => videoList,
		() => videoList,
		() => `${auth.epoch}:videos:${cat}:${searched}`
	);
	const nothing = $derived(
		!!res &&
			!top &&
			!songRows.length &&
			!videos.length &&
			!res.albums.length &&
			!res.artists.length &&
			!res.playlists.length
	);

	const CATS: Cat[] = ['all', 'songs', 'videos', 'albums', 'artists', 'playlists'];
	const LABEL = $derived<Record<Cat, string>>({
		all: t('common.all'),
		songs: t('common.songs'),
		videos: t('common.videos'),
		albums: t('common.albums'),
		artists: t('common.artists'),
		playlists: t('common.playlists')
	});
	const chipClass = (active: boolean) =>
		`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
			active
				? 'bg-primary text-primary-foreground'
				: 'bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground'
		}`;

	// --- Spotify mode ------------------------------------------------------------------------------
	const spChip = (active: boolean) =>
		`h-8 shrink-0 cursor-pointer rounded-full px-3 text-sm transition-colors ${
			active ? 'bg-white text-black' : 'bg-white/7 text-white hover:bg-white/10'
		}`;
	const KIND = $derived<Record<BrowseItem['kind'], string>>({
		song: t('common.song_singular'),
		album: t('common.album_singular'),
		artist: t('common.artist_singular'),
		playlist: t('common.playlist_singular')
	});
	// Spotify's cards say "Artist" under an artist, where YouTube's line is a subscriber count.
	const cardSub = (i: BrowseItem) => (i.kind === 'artist' ? KIND.artist : undefined);
	// The video shelf is cards, which take browse items; these play as songs, as the rows did.
	const videoItems = $derived(
		videos.map(
			(v): BrowseItem => ({
				kind: 'song',
				id: v.video_id,
				title: v.title,
				subtitle: v.artists,
				thumbnail: v.thumbnail,
				duration: v.duration,
				albumId: v.album_id,
				artistRuns: v.artist_runs,
				explicit: v.explicit,
				isUpload: v.is_upload
			})
		)
	);

	// The top result card: the kind in its pill, so the line beside it drops YouTube's own
	// leading "Album •" (in whatever language) rather than say it twice.
	const topSub = $derived.by(() => {
		if (!top) return '';
		const parts = (top.subtitle ?? '').split(' • ').filter(Boolean);
		if (parts[0]?.toLowerCase() === KIND[top.kind].toLowerCase()) parts.shift();
		return parts.join(' • ');
	});
	const topActive = $derived(
		!!top &&
			(top.kind === 'song'
				? playback.now?.videoId === top.id
				: playback.queue.sourceId === top.id && !!playback.queue.items[playback.queue.currentIndex])
	);
	const topPlaying = $derived(topActive && !playback.paused);
	let topBusy = $state(false);
	let topFailed = $state('');
	async function playTop() {
		if (!top || topBusy) return;
		if (topActive) return api.togglePause();
		// An artist has nothing to fetch and play in order; its radio is what "play" means (TopResult).
		if (top.kind === 'artist') return startRadio('artist', top.id, top.title);
		topBusy = true;
		try {
			await playItem(top);
		} finally {
			topBusy = false;
		}
	}

	// The field sits on the header's wash until it pins to the top, and only then needs a
	// background of its own (home's chip bar does the same).
	let stuck = $state(false);
	function stickWatch(node: HTMLElement) {
		const io = new IntersectionObserver(
			([e]) => (stuck = !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)),
			{ root: node.closest('main') }
		);
		io.observe(node);
		return () => io.disconnect();
	}
</script>

{#snippet rows(list: SongItem[], sel: TrackSelection, indexed = false)}
	<TrackSelectionBar selection={sel} />
	{#each list as song, i (JSON.stringify([song.video_id, i]))}
		<TrackRow
			{song}
			index={indexed ? i : undefined}
			selection={sel}
			selectionKey={sel.visibleKeys[i]}
			showPlayCount
			active={playback.now?.videoId === song.video_id}
			onplay={() => playSong(song)}
			onAdd={() => openAddToPlaylist(song)}
		/>
	{:else}
		<p class="text-sm text-muted-foreground">{t('common.nothing_found')}</p>
	{/each}
{/snippet}

{#snippet cover(params: string, cls = 'mood-art')}
	{@const url = art[params]}
	{#if url}
		<!-- 200 for 1x and 400 for 2x, the two sizes MediaCard verified against the CDN. A cover that
		     still fails is dropped for this visit, leaving the frame's tint. -->
		<img
			class={cls}
			src={thumb(url, 200)}
			srcset="{thumb(url, 200)} 1x, {thumb(url, 400)} 2x"
			alt=""
			loading="lazy"
			draggable="false"
			onload={(e) => e.currentTarget.classList.add('ready')}
			onerror={() => (art[params] = '')}
		/>
	{/if}
{/snippet}

{#snippet spHeading(title: string, onMore?: () => void)}
	<div class="flex items-end justify-between gap-4">
		<h2 class="truncate text-2xl font-bold text-white">
			{#if onMore}
				<button class="cursor-pointer hover:underline" onclick={onMore}>{title}</button>
			{:else}
				{title}
			{/if}
		</h2>
		{#if onMore}
			<button
				class="shrink-0 cursor-pointer pb-1 text-sm font-bold text-[#b3b3b3] hover:underline"
				onclick={onMore}
			>
				{t('spotify.show_all')}
			</button>
		{/if}
	</div>
{/snippet}

{#snippet spCardSkeletons(n: number)}
	{#each Array(n) as _, i (i)}
		<div class="flex flex-col gap-2 p-3">
			<div class="aspect-square rounded-md bg-white/7"></div>
			<div class="h-4 w-3/4 rounded bg-white/7"></div>
			<div class="h-3.5 w-1/2 rounded bg-white/7"></div>
		</div>
	{/each}
{/snippet}

{#if spotifyMode.on}
	<!-- Spotify's search page. The field is the titlebar's; this is the browse grid under an empty
	     one, and the results, with their filter chips pinned to the top of the panel. -->
	<div class="@container pb-8" bind:this={root}>
		{#if res || searching}
			<div class="sticky top-0 z-20 flex items-center gap-2 bg-background px-6 py-3">
				<div class="rail flex min-w-0 flex-1 gap-2 overflow-x-auto" role="group" aria-label={t('search.filters')}>
					{#each CATS as c (c)}
						{#if c !== 'videos' || videos.length}
							<button class={spChip(cat === c)} aria-pressed={cat === c} onclick={() => pickCat(c)}>
								{LABEL[c]}
							</button>
						{/if}
					{/each}
				</div>
				{#if cat === 'songs'}
					<TrackSelectButton {selection} />
				{:else if cat === 'videos'}
					<TrackSelectButton selection={videoSelection} />
				{/if}
			</div>
		{/if}

		<div class="px-6 {res || searching ? 'pt-3' : 'pt-6'}" {@attach commitOnUse}>
			{#if error}
				<ErrorState message={error} onRetry={() => runSearch(uncommitted !== query)} />
			{:else if searching}
				<div class="flex flex-col gap-6" aria-hidden="true">
					<div class="grid gap-6 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
						<div class="flex flex-col gap-2">
							<div class="h-8 w-36 rounded bg-white/7"></div>
							<div class="h-56 rounded-lg bg-white/7"></div>
						</div>
						<div class="flex flex-col gap-2">
							<div class="h-8 w-24 rounded bg-white/7"></div>
							{#each Array(4) as _, i (i)}
								<div class="flex h-14 items-center gap-3 px-2">
									<div class="size-10 shrink-0 rounded bg-white/7"></div>
									<div class="flex flex-1 flex-col gap-1.5">
										<div class="h-4 w-2/5 rounded bg-white/7"></div>
										<div class="h-3.5 w-1/4 rounded bg-white/7"></div>
									</div>
								</div>
							{/each}
						</div>
					</div>
					<div class="flex flex-col gap-2">
						<div class="h-8 w-32 rounded bg-white/7"></div>
						<div class="-mx-3 grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] grid-rows-[auto] auto-rows-[0] overflow-hidden">
							{@render spCardSkeletons(8)}
						</div>
					</div>
				</div>
			{:else if res && nothing}
				<div class="flex flex-col items-center gap-3 py-16 text-center">
					<p class="text-2xl font-bold text-white">{t('common.no_results', { query: searched })}</p>
					<p class="text-base text-[#b3b3b3]">{t('spotify.search.no_results_hint')}</p>
				</div>
			{:else if res && cat === 'all'}
				<div class="content-in flex flex-col gap-6">
					{#if top || songList.length}
						<div
							class="grid gap-6 {top && songList.length
								? '@3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'
								: ''}"
						>
							{#if top}
								<section class="flex min-w-0 flex-col gap-2">
									{@render spHeading(t('common.top_result'))}
									<!-- The card, as Spotify's: art, the title at display size, the kind in a
									     pill, and a green play button that comes up on hover. -->
									<div class="group relative flex-1" data-ctx>
										<div
											role="button"
											tabindex="0"
											class="flex h-full cursor-pointer flex-col gap-5 rounded-lg bg-[#181818] p-5 transition-colors duration-300 hover:bg-[#282828]"
											onclick={() => openItem(top)}
											onkeydown={(e) => {
												if (e.target !== e.currentTarget) return;
												if (e.key === 'Enter' || e.key === ' ') {
													e.preventDefault();
													openItem(top);
												}
											}}
											title={top.title}
										>
											<div
												class="flex size-[92px] shrink-0 items-center justify-center overflow-hidden bg-[#282828] shadow-[0_8px_24px_rgb(0_0_0/0.5)] {top.kind ===
												'artist'
													? 'rounded-full'
													: 'rounded'}"
											>
												{#if top.thumbnail && topFailed !== top.thumbnail}
													<img
														src={thumb(top.thumbnail, 200)}
														alt=""
														class="h-full w-full object-cover"
														draggable="false"
														onerror={() => (topFailed = top.thumbnail ?? '')}
													/>
												{:else}
													<LogoMark class="size-1/2 text-white/20" />
												{/if}
											</div>
											<div class="min-w-0 pr-16">
												<p class="line-clamp-2 text-[2rem] font-bold leading-tight tracking-[-0.02em] text-white">
													{top.title}
												</p>
												<div class="mt-2 flex min-w-0 items-center gap-2 text-sm text-[#b3b3b3]">
													<span class="shrink-0 rounded-full bg-[#121212] px-3 py-1 font-bold text-white">
														{KIND[top.kind]}
													</span>
													{#if top.explicit}<ExplicitIcon class="h-3.5 w-3.5 shrink-0" />{/if}
													{#if topSub}<span class="truncate">{topSub}</span>{/if}
												</div>
											</div>
										</div>
										<SpPlayButton
											size="md"
											playing={topPlaying}
											busy={topBusy}
											label={topPlaying ? t('player.pause') : t('a11y.play_item', { title: top.title })}
											onclick={playTop}
											class="absolute bottom-5 right-5 shadow-[0_8px_8px_rgb(0_0_0/0.3)] transition-[opacity,translate,transform] duration-300 {topActive ||
											topBusy
												? 'translate-y-0 shown'
												: 'translate-y-2 opacity-0 group-hover:translate-y-0 group-hover:shown focus-visible:translate-y-0 focus-visible:shown'}"
										/>
									</div>
								</section>
							{/if}
							{#if songList.length}
								<section class="flex min-w-0 flex-col gap-2">
									{@render spHeading(t('common.songs'), () => pickCat('songs'))}
									<div>{@render rows(songList, selection)}</div>
								</section>
							{/if}
						</div>
					{/if}
					{#if res.artists.length}
						<SpShelf
							title={t('common.artists')}
							items={res.artists}
							subtitle={cardSub}
							onMore={() => pickCat('artists')}
						/>
					{/if}
					{#if res.albums.length}
						<SpShelf title={t('common.albums')} items={res.albums} onMore={() => pickCat('albums')} />
					{/if}
					{#if res.playlists.length}
						<SpShelf
							title={t('common.playlists')}
							items={res.playlists}
							onMore={() => pickCat('playlists')}
						/>
					{/if}
					{#if videoItems.length}
						<SpShelf title={t('common.videos')} items={videoItems} onMore={() => pickCat('videos')} />
					{/if}
				</div>
			{:else if res && cat === 'songs'}
				<div class="content-in">{@render rows(songList, selection, true)}</div>
			{:else if res && cat === 'videos'}
				<div class="content-in">{@render rows(videoList, videoSelection, true)}</div>
			{:else if res}
				{#if cardsLoading}
					<div class="-mx-3 grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]" aria-hidden="true">
						{@render spCardSkeletons(12)}
					</div>
				{:else if cardsError}
					<ErrorState message={cardsError} onRetry={() => loadCards(searched, cat as CardCat)} />
				{:else if cards.length}
					<div class="content-in -mx-3 grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))]">
						{#each cards as item (item.id + item.title)}
							<SpCard {item} subtitle={cardSub(item)} />
						{/each}
					</div>
				{:else}
					<p class="text-sm text-[#b3b3b3]">{t('common.nothing_found')}</p>
				{/if}
			{:else}
				<div class="content-in flex flex-col gap-8">
					{#if personal.searches.length}
						<section class="flex flex-col gap-2">
							<div class="flex items-end justify-between gap-4">
								<h2 class="truncate text-2xl font-bold text-white">{t('search.recent')}</h2>
								<button
									class="shrink-0 cursor-pointer pb-1 text-sm font-bold text-[#b3b3b3] hover:underline"
									onclick={clearSearches}
								>
									{t('search.clear_recent')}
								</button>
							</div>
							<!-- Your Library's rows: a 48px tile (a search mark, as a query has no art),
							     the query, and its remove button on hover. -->
							<div class="-mx-2 grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-x-2">
								{#each personal.searches as { q } (q)}
									<div class="group flex h-16 items-center gap-1 rounded-md p-2 hover:bg-white/7">
										<button
											class="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
											onclick={() => searchFor(q)}
										>
											<span
												class="flex size-12 shrink-0 items-center justify-center rounded bg-[#282828] text-[#b3b3b3]"
											>
												<HugeiconsIcon icon={Search01Icon} class="h-5 w-5" />
											</span>
											<span class="truncate text-base text-white">{q}</span>
										</button>
										<button
											class="invisible flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] hover:text-white group-hover:visible group-focus-within:visible"
											aria-label={t('search.forget', { query: q })}
											title={t('search.forget', { query: q })}
											onclick={() => forgetSearch(q)}
										>
											<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
										</button>
									</div>
								{/each}
							</div>
						</section>
					{/if}
					{#if moods === null}
						<section class="flex flex-col gap-4" aria-hidden="true">
							<div class="h-8 w-36 rounded bg-white/7"></div>
							<div class="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4 @3xl:gap-6">
								{#each Array(12) as _, i (i)}
									<div class="aspect-[251/141] rounded-lg bg-white/7"></div>
								{/each}
							</div>
						</section>
					{:else}
						<!-- Spotify's "Browse all" tiles. With YouTube's several sections (For you, Moods &
						     moments, Genres) each keeps its own title instead. -->
						{#each moods as sec (sec.title)}
							<section class="flex flex-col gap-4">
								<h2 class="truncate text-2xl font-bold text-white">
									{moods.length > 1 ? sec.title : t('spotify.search.browse_all')}
								</h2>
								<div class="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-4 @3xl:gap-6">
									{#each sec.items as m (m.params)}
										<button
											class="relative aspect-[251/141] cursor-pointer overflow-hidden rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
											style="background-color: {m.color}"
											onclick={() => openMood(m)}
										>
											<span class="absolute inset-x-0 top-0 z-10 p-4">
												<span class="line-clamp-2 text-2xl font-bold leading-tight break-words text-white">
													{m.title}
												</span>
											</span>
											{@render cover(
												m.params,
												'absolute bottom-0 right-0 size-[100px] rounded object-cover opacity-0 shadow-[0_2px_4px_rgb(0_0_0/0.2)] transition-opacity duration-300 [transform:rotate(25deg)_translate(18%,-2%)] [&.ready]:opacity-100'
											)}
										</button>
									{/each}
								</div>
							</section>
						{/each}
						{#if !moods.length && !personal.searches.length}
							<p class="text-sm text-[#b3b3b3]">{t('common.search_prompt')}</p>
						{/if}
					{/if}
				</div>
			{/if}
		</div>
	</div>
{:else}
<!-- Scrolls <main> like every other page, so the layout's scroll snapshot brings you back to where
     you were when you return from a result. isolate: the wash below sits at -z-10 inside it. -->
<div class="relative isolate" bind:this={root}>
	<div
		class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-72 overflow-hidden"
		aria-hidden="true"
	>
		<div
			class="absolute inset-0 opacity-[0.18]"
			style="background:radial-gradient(90% 75% at 10% 0%, var(--primary) 0%, transparent 70%)"
		></div>
		<div class="absolute inset-0 bg-gradient-to-b from-transparent to-background"></div>
	</div>

	<h1 class="px-6 pt-10 font-heading text-4xl font-bold tracking-tight">{t('common.search')}</h1>

	<div class="h-px" {@attach stickWatch}></div>
	<div
		class="sticky top-0 z-20 px-6 pb-3 pt-4 transition-colors duration-200 {stuck
			? 'bg-background'
			: ''}"
	>
		<form
			id="search-form"
			class="relative max-w-2xl"
			onsubmit={(e) => {
				e.preventDefault();
				submitSearch();
			}}
		>
			<HugeiconsIcon
				icon={Search01Icon}
				class="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-muted-foreground"
			/>
			<SearchSuggest
				bind:value={query}
				placeholder={t('common.search_placeholder')}
				inputClass="h-12 rounded-full bg-card/80 pl-12 text-base shadow-sm md:text-base"
				onpick={() => {
					lastQuery = query;
					noteSearch(query);
				}}
			/>
			{#if query}
				<button
					type="button"
					class="absolute right-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
					aria-label={t('a11y.clear_search')}
					title={t('a11y.clear_search')}
					onclick={(e) => {
						clearSearch(e.currentTarget.form?.querySelector('input'));
						goto('/search', { keepFocus: true });
					}}
				>
					<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
				</button>
			{/if}
		</form>
		{#if res || searching}
			<div class="mt-3 flex items-center gap-2">
				<div class="rail flex min-w-0 flex-1 gap-2 overflow-x-auto" role="group" aria-label={t('search.filters')}>
					{#each CATS as c (c)}
						<!-- Hidden with music videos off: there is no such thing as a video search then. -->
						{#if c !== 'videos' || videos.length}
							<button
								class={chipClass(cat === c)}
								aria-pressed={cat === c}
								onclick={() => pickCat(c)}
							>
								{LABEL[c]}
							</button>
						{/if}
					{/each}
				</div>
				{#if cat === 'songs'}
					<TrackSelectButton {selection} />
				{:else if cat === 'videos'}
					<TrackSelectButton selection={videoSelection} />
				{/if}
			</div>
		{/if}
		{#if stuck}
			<div
				class="pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-background to-transparent"
			></div>
		{/if}
	</div>

	<div class="px-6 pb-10 pt-4">
		{#if error}
			<ErrorState message={error} onRetry={runSearch} />
		{:else if searching}
			<div class="flex flex-col gap-10" aria-hidden="true">
				<section>
					<Skeleton class="mb-4 h-6 w-40 rounded" />
					{#each Array(5) as _, i (i)}
						<TrackRowSkeleton />
					{/each}
				</section>
				<section>
					<Skeleton class="mb-4 h-6 w-32 rounded" />
					<div class="flex gap-2 overflow-hidden pb-2">
						{#each Array(5) as _, i (i)}
							<div class="w-40 shrink-0"><MediaCardSkeleton /></div>
						{/each}
					</div>
				</section>
			</div>
		{:else if res && nothing}
			<p class="text-sm text-muted-foreground">{t('common.no_results', { query: searched })}</p>
		{:else if res && cat === 'all'}
			<div class="content-in @container flex flex-col gap-10">
				{#if top || songList.length}
					<div
						class="grid gap-x-8 gap-y-10 {top && songList.length
							? '@4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]'
							: ''}"
					>
						{#if top}
							<section class="min-w-0">
								<SectionHeading title={t('common.top_result')} icon={SparklesIcon} />
								<TopResult item={top} related={res.top.slice(1)} />
							</section>
						{/if}
						{#if songList.length}
							<section class="min-w-0">
								<SectionHeading
									title={t('common.songs')}
									icon={MusicNote01Icon}
									onMore={() => pickCat('songs')}
								>
									<TrackSelectButton {selection} />
								</SectionHeading>
								{@render rows(songList, selection)}
							</section>
						{/if}
					</div>
				{/if}
				{#if res.albums.length}
					<Shelf title={t('common.albums')} items={res.albums} onMore={() => pickCat('albums')} />
				{/if}
				{#if res.artists.length}
					<Shelf title={t('common.artists')} items={res.artists} onMore={() => pickCat('artists')} />
				{/if}
				{#if videoList.length}
					<section>
						<SectionHeading
							title={t('common.videos')}
							icon={Video01Icon}
							onMore={() => pickCat('videos')}
						>
							<TrackSelectButton selection={videoSelection} />
						</SectionHeading>
						{@render rows(videoList, videoSelection)}
					</section>
				{/if}
				{#if res.playlists.length}
					<Shelf
						title={t('common.playlists')}
						items={res.playlists}
						onMore={() => pickCat('playlists')}
					/>
				{/if}
			</div>
		{:else if res && cat === 'songs'}
			<div class="content-in">{@render rows(songList, selection)}</div>
		{:else if res && cat === 'videos'}
			<div class="content-in">{@render rows(videoList, videoSelection)}</div>
		{:else if res}
			{#if cardsLoading}
				<div class="card-grid">
					{#each Array(12) as _, i (i)}
						<MediaCardSkeleton />
					{/each}
				</div>
			{:else if cardsError}
				<ErrorState message={cardsError} onRetry={() => loadCards(searched, cat as CardCat)} />
			{:else if cards.length}
				<div class="card-grid content-in">
					{#each cards as item (item.id + item.title)}
						<MediaCard {item} />
					{/each}
				</div>
			{:else}
				<p class="text-sm text-muted-foreground">{t('common.nothing_found')}</p>
			{/if}
		{:else}
			<div class="content-in flex flex-col gap-10">
				{#if personal.searches.length}
					<section>
						<SectionHeading title={t('search.recent')} icon={Clock01Icon}>
							<button
								class="shrink-0 cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
								onclick={clearSearches}
							>
								{t('search.clear_recent')}
							</button>
						</SectionHeading>
						<div class="flex flex-wrap gap-2">
							{#each personal.searches as { q } (q)}
								<div
									class="flex items-center rounded-full bg-foreground/5 text-sm transition-colors hover:bg-foreground/10"
								>
									<button
										class="flex cursor-pointer items-center gap-2 py-1.5 pl-3.5 pr-1.5 font-medium text-foreground/80 hover:text-foreground"
										onclick={() => searchFor(q)}
									>
										<HugeiconsIcon icon={Search01Icon} class="h-3.5 w-3.5 text-muted-foreground" />
										{q}
									</button>
									<button
										class="mr-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground"
										aria-label={t('search.forget', { query: q })}
										title={t('search.forget', { query: q })}
										onclick={() => forgetSearch(q)}
									>
										<HugeiconsIcon icon={Cancel01Icon} class="h-3 w-3" />
									</button>
								</div>
							{/each}
						</div>
					</section>
				{/if}
				{#if moods === null}
					<section aria-hidden="true">
						<Skeleton class="mb-4 h-6 w-44 rounded" />
						<div class="mood-grid moods">
							{#each Array(12) as _, i (i)}
								<Skeleton class="h-28 rounded-2xl" />
							{/each}
						</div>
					</section>
				{:else}
					{#each moods as sec, i (sec.title)}
						{@const kind = moodKind(i, moods.length)}
						<section>
							<SectionHeading title={sec.title} icon={MOOD_ICON[kind]} />
							<div class="mood-grid {kind}">
								{#each sec.items as m (m.params)}
									<button class="mood" style="--mood: {m.color}" onclick={() => openMood(m)}>
										<span class="mood-title">
											{#if kind === 'genres'}<span class="mood-dot"></span>{/if}{m.title}
										</span>
										{#if kind === 'for-you'}
											<span class="mood-logo"><img src={appIcon.src} alt="" /></span>
											{@render cover(m.params)}
										{:else if kind === 'moods'}
											<span class="mood-pill"></span>
											<span class="mood-disc"><span class="mood-spin">{@render cover(m.params)}</span></span>
										{:else}
											<span class="mood-sleeve">{@render cover(m.params)}</span>
										{/if}
									</button>
								{/each}
							</div>
						</section>
					{/each}
					{#if !moods.length && !personal.searches.length}
						<p class="text-sm text-muted-foreground">{t('common.search_prompt')}</p>
					{/if}
				{/if}
			</div>
		{/if}
	</div>
</div>
{/if}
