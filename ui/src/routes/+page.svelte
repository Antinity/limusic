<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { fade } from 'svelte/transition';
	import { goto } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		ArrowUpBigIcon,
		DashboardSquareEditIcon,
		IterationCcwIcon,
		ListRestartIcon,
		MusicNote01Icon,
		ViewOffSlashIcon
	} from '@hugeicons/core-free-icons';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import LimusicLoader from '$lib/components/LimusicLoader.svelte';
	import { Button } from '$lib/components/ui/button';
	import MediaCardSkeleton from '$lib/components/MediaCardSkeleton.svelte';
	import ErrorState from '$lib/components/ErrorState.svelte';
	import HomeHero from '$lib/components/HomeHero.svelte';
	import Shortcuts from '$lib/components/Shortcuts.svelte';
	import RecentRail from '$lib/components/RecentRail.svelte';
	import Shelf from '$lib/components/Shelf.svelte';
	import ForgottenFavourites from '$lib/components/ForgottenFavourites.svelte';
	import FamiliarArtists from '$lib/components/FamiliarArtists.svelte';
	import LiveNow from '$lib/components/LiveNow.svelte';
	import HomeLayoutDialog from '$lib/components/HomeLayoutDialog.svelte';
	import RecapPopup from '$lib/components/RecapPopup.svelte';
	import TrackRowSkeleton from '$lib/components/TrackRowSkeleton.svelte';
	import * as api from '$lib/api';
	import type { BrowseItem, HomeChip, HomePage, HomeSection } from '$lib/api';
	import {
		auth,
		library,
		adoptHomeKinds,
		personal,
		playback,
		seedOnRepeatPick,
		toast
	} from '$lib/player.svelte';
	import { t } from '$lib/i18n.svelte';
	import {
		HOME_KINDS,
		arrangeSections,
		freshen,
		hiddenSections,
		interleave,
		recentItems
	} from '$lib/personal';
	import { getCached, putCached } from '$lib/pagecache';
	import { spotifyMode } from '$lib/spotify.svelte';
	import SpShelf from '$lib/components/spotify/SpShelf.svelte';
	import SpRecapBanner from '$lib/components/spotify/SpRecapBanner.svelte';
	import SpPlayButton from '$lib/components/spotify/SpPlayButton.svelte';
	import ItemMenu from '$lib/components/ItemMenu.svelte';
	import LogoMark from '$lib/components/LogoMark.svelte';
	import ShortcutPicker from '$lib/components/ShortcutPicker.svelte';
	import { artistPage, openItem, playItem } from '$lib/browse';
	import { thumb } from '$lib/thumb';
	import { artworkAccent } from '$lib/artcolor';
	import { setDragItem } from '$lib/dnd';
	import { MAX_PICKS } from '$lib/personal';

	const FORGOTTEN_KEY = 'home:forgotten';

	let home = $state<HomePage | null>(null);
	let loading = $state(true);
	let error = $state<string | null>(null);
	// The mood chips + which one is active. Kept out of `home` so the row survives a filter switch's
	// loading state (every home response carries the same chips anyway).
	let chips = $state<HomeChip[]>([]);
	let selected = $state<string | null>(null);
	let loadingMore = $state(false);
	let moreError = $state(false);
	// Anything already on the Shortcuts grid is dropped: a shortcut is something you play, so the two
	// lists otherwise converge on the same handful of items and the top of home shows them twice in
	// two different shapes. Recents earn their space by being what Shortcuts *isn't*. Nine survivors
	// = three full columns; the window is generous because most of it gets filtered away.
	const pinned = $derived(new Set(personal.picks.map((p) => p.id)));
	// Same snapshot problem as the Shortcuts tiles: the stored card is what it looked like when it
	// was last played from, so the live library row wins where there is one (#67).
	const recent = $derived(
		recentItems(personal, 100)
			.filter((r) => !pinned.has(r.id))
			.slice(0, 9)
			.map((r) => freshen(r, library.items))
	);

	// A faint tint at rest, the accent when on, so the one active filter is the only saturated thing
	// above the feed. Tinted rather than outlined: a row of outlines was another dozen lines on a page
	// that had too many (#319), and a tint of the foreground reads on the artwork and on a plain page.
	const chipClass = (active: boolean) =>
		`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
			active
				? 'bg-primary text-primary-foreground'
				: 'bg-foreground/5 text-foreground/75 hover:bg-foreground/10 hover:text-foreground'
		}`;

	// The chips stay while a filter is on even when Edit home switched them off: "All" is the way out.
	const showChips = $derived(chips.length > 0 && (personal.home.chips || !!selected));
	/** Anything in the chip row besides Edit Home: the chips, or their skeletons on a cold load. */
	const chipRow = $derived(showChips || (loading && personal.home.chips));
	// The chip bar sits on the header's artwork until it pins to the top, and only then needs a
	// background of its own. Opaque at rest, it cut a hard band across the artwork right under the
	// greeting. The sentinel is the line the bar leaves behind when it sticks.
	let stuck = $state(false);
	function stickWatch(node: HTMLElement) {
		const io = new IntersectionObserver(
			([e]) => (stuck = !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0)),
			{ root: node.closest('main') }
		);
		io.observe(node);
		return () => io.disconnect();
	}

	// "Forgotten favourites" is pulled out of the feed and rendered as a list above it (see the
	// markup) — the shelf's cards say nothing about a song, and this one is meant to be read.
	// Songs only: if YouTube ever fills that shelf with something else, it stays a normal card row.
	const isForgotten = (s: HomeSection) =>
		s.kind === 'forgotten' && s.items.some((i) => i.kind === 'song');
	// Held separately from `home`, not derived from it: YouTube sends the shelf a page or two into the
	// feed, so it survives the revalidating `home = fresh` that drops back to page one, and a revisit
	// reads it from the cache instead of walking continuations again.
	let forgotten = $state<HomeSection | null>(null);
	let seeking = $state(false); // walking continuations to find it — the slot shows a skeleton
	// Every shelf the feed sends. The ones innertube recognises (`HOME_KINDS`) are keyed by kind, so
	// hiding or moving them holds in every language; the rest by YouTube's title. Home used to drop
	// the rest when signed in, which also dropped every known shelf whose title the table lacks (a
	// language added since the capture, or YouTube renaming one) while Edit home said it was on (#741).
	const homeKinds = new Set<string>(HOME_KINDS);
	const feed = $derived(home?.sections.filter((s) => !isForgotten(s)) ?? []);

	// --- the arrangement the user set in Edit home (personal.ts) --------------------------------
	// The sections the app builds itself get reserved keys (a YouTube shelf title can't start with
	// "@"), so they keep their slot even before (or without) any content to show.
	const SHORTCUTS = '@shortcuts';
	const RECENT = '@recent';
	const FAMILIAR = '@familiar';
	const LIVE = '@live';
	const FORGOTTEN = '@forgotten';
	type Block =
		| { id: string; key: string; title: string; shelf?: undefined }
		| { id: string; key: string; title: string; shelf: HomeSection };
	let editing = $state(false);
	const hidden = $derived(hiddenSections(personal));
	/** Ours above the feed, in the order they sit on a home nobody has arranged. */
	// Spotify's home opens on its grid of recent tiles, which is what Jump back in becomes in Spotify
	// mode, so there it comes ahead of Shortcuts on a home nobody has arranged.
	const local = $derived.by<Block[]>(() => {
		const shortcuts = { id: SHORTCUTS, key: SHORTCUTS, title: t('home.shortcuts') };
		const recents = { id: RECENT, key: RECENT, title: t('home.jump_back_in') };
		return [
			...(spotifyMode.on ? [recents, shortcuts] : [shortcuts, recents]),
			{ id: FAMILIAR, key: FAMILIAR, title: t('home.familiar_artists') },
			{ id: FORGOTTEN, key: FORGOTTEN, title: t('home.forgotten_favourites') }
		];
	});
	/** Below the feed until the user moves it. */
	const live = $derived<Block>({ id: LIVE, key: LIVE, title: t('home.live_now') });
	/**
	 * Every section home can show, in the user's order, hidden ones included. Shelves are keyed on
	 * their kind, the same in every language, but rendered under a positional id, because a feed
	 * walked far enough does repeat one.
	 *
	 * A mood feed is the chip's: YouTube's order, none of ours, and none of home's arrangement.
	 */
	const blocks = $derived.by(() => {
		const shelves: Block[] = feed.map((s, i) => ({
			id: `${i}:${s.title}`,
			key: s.kind ?? s.title,
			// Our name for it, as on Android: YouTube now calls it "Song mixes", Edit home "Quick picks".
			// Home only; a mood chip's feed keeps YouTube's titles.
			title: s.kind === 'quick_picks' && !selected ? t('home.kinds.quick_picks') : s.title,
			shelf: s
		}));
		return selected ? shelves : arrangeSections([...local, ...shelves, live], personal);
	});
	const visible = $derived(selected ? blocks : blocks.filter((b) => !hidden.has(b.key)));
	/**
	 * What Edit home lists: ours and every kind home knows, whether or not the feed has sent it yet
	 * (it arrives a page at a time, and a section can be hidden or moved before the page gets to it).
	 * Under our own labels, so the list reads the same before anything has loaded. The other shelves
	 * loaded so far join them, under YouTube's title: only what this feed sent, never a pile of every
	 * title ever seen (#476).
	 */
	const known = $derived.by(() => {
		const rows = new Map<string, { key: string; title: string }>();
		for (const b of local) rows.set(b.key, b);
		for (const k of HOME_KINDS) rows.set(k, { key: k, title: t(`home.kinds.${k}`) });
		if (!selected) for (const b of blocks) if (!rows.has(b.key)) rows.set(b.key, b);
		rows.set(LIVE, live); // last, unless the loop above already placed it
		return arrangeSections([...rows.values()], personal);
	});

	// Older arrangements are keyed by shelf title; move them over as the feed names the kinds.
	// Untracked: it reads the arrangement it rewrites, which would re-run this effect.
	$effect(() => {
		const sections = !selected && home?.sections;
		if (sections && sections.length) untrack(() => adoptHomeKinds(sections));
	});

	/** Latch the shelf whenever a page turns out to carry it. Called after every `home` change. */
	function noteForgotten() {
		const found = home?.sections.find(isForgotten);
		if (found) {
			forgotten = found;
			putCached(FORGOTTEN_KEY, found);
		}
		return !!found;
	}

	/** Forgotten favourites renders at the top but arrives deep in the feed. */
	const wantForgotten = () => !forgotten && !hidden.has(FORGOTTEN);

	/**
	 * A custom arrangement can only be honoured for the shelves that have loaded, so a section the
	 * user dragged upwards stayed missing until they scrolled to wherever YouTube actually put it.
	 * True while some section ranked *above* one already on screen hasn't arrived yet — the ones
	 * ranked below it land at the bottom regardless, which is what scrolling is for.
	 */
	function missingRanked() {
		const order = personal.home.order;
		if (!order.length) return false;
		const rank = new Map(order.map((k, i) => [k, i]));
		const here = new Set([SHORTCUTS, RECENT, FAMILIAR, LIVE, FORGOTTEN, ...feed.map((s) => s.kind)]);
		let deepest = -1;
		for (const [k, r] of rank) if (here.has(k) && r > deepest) deepest = r;
		// Kinds only: a title key left from another language would never arrive.
		for (const [k, r] of rank)
			if (r < deepest && homeKinds.has(k) && !here.has(k) && !hidden.has(k)) return true;
		return false;
	}

	/**
	 * Walk a few continuations up front rather than leaving those slots empty until the reader
	 * happens to scroll past them. Bounded — the feed is long and this is a nicety.
	 */
	async function seekForgotten(params: string | null) {
		if (params) return; // a mood feed is the chip's, and its shelves aren't home's
		seeking = true;
		try {
			for (let i = 0; i < 6; i++) {
				if (moreError || loadingMore) return;
				if (!wantForgotten() && !missingRanked()) return;
				if (selected !== params || !home?.continuation) return;
				await loadMore(); // latches the forgotten shelf itself if the page carries it
			}
		} finally {
			seeking = false;
		}
	}

	function showMore(section: { title: string; moreBrowseId?: string; moreParams?: string }) {
		const q = new URLSearchParams({ id: section.moreBrowseId!, title: section.title });
		if (section.moreParams) q.set('params', section.moreParams);
		goto(`/list?${q.toString()}`);
	}

	// One key per view of the feed — the base feed, or this mood chip's filter of it.
	const homeKey = () => (selected ? `home:${selected}` : 'home');

	async function load(params: string | null = selected) {
		selected = params;
		const key = homeKey();
		const hit = getCached<HomePage>(key);
		forgotten = params ? null : getCached<HomeSection>(FORGOTTEN_KEY);
		if (hit) {
			home = hit;
			loading = false;
			noteForgotten();
			cater(hit, params);
			// Show the cached feed and leave it alone for this visit. A background revalidation
			// replaces the whole feed on return and re-lays out every section under the restored
			// scroll position — trading freshness for a stable page. The five minutes runs from
			// the last write, not the visit: putCached re-stamps the entry on every write, and
			// loadMore writes here too, so a session that keeps scrolling home can sit on the
			// same page 1 content well past five minutes.
			return;
		}
		loading = true;
		error = null;
		try {
			const fresh = await api.getHome(params ?? undefined);
			// A stale response from a chip the user already clicked away from must not win.
			if (selected !== params) return;
			home = fresh;
			putCached(key, fresh);
			noteForgotten();
			cater(fresh, params);
			seekForgotten(params); // background: the feed is already on screen
		} catch (e) {
			if (!hit) error = String(e);
		} finally {
			loading = false;
		}
	}

	async function loadMore() {
		const token = home?.continuation;
		if (!token || loadingMore) return;
		loadingMore = true;
		moreError = false;
		const params = selected; // guard against chip switches mid-flight
		try {
			const more = await api.getHomeMore(token);
			if (selected !== params || home?.continuation !== token) return; // stale
			home = {
				...home!,
				sections: [...home!.sections, ...more.sections],
				// An empty page would leave the sentinel in view with nothing to show — treat it as the end.
				continuation: more.sections.length ? more.continuation : undefined
			};
			// The appended pages live only in the response otherwise — cache the whole feed, or a
			// back-navigation off the first page shows a stub of home and the restore clamps early.
			putCached(homeKey(), home);
			noteForgotten();
		} catch (e) {
			// Stop auto-loading and offer a retry — auto-retrying a visible sentinel would spin.
			moreError = true;
			toast.error(t('toasts.could_not_load_more'));
		} finally {
			loadingMore = false;
		}
	}

	// Home doesn't scroll itself — <main> in the layout is the scroller, so the back-to-top button
	// has to watch the ancestor rather than the window.
	let scroller = $state<HTMLElement | null>(null);
	let scrolled = $state(false);
	let recapPopup = $state(false); // holds the back-to-top button's corner while it's up
	// On a strip covering the page's first 400px: out of view means scrolled past it. An observer
	// rather than a scroll listener reading scrollTop, which forced a layout on every scroll event
	// that found one pending (perf/framecost.py: `jsElement_scrollTop -> updateLayout` in a fifth of
	// the main thread's samples while Home scrolled on WebKitGTK).
	function watchScroll(node: HTMLElement) {
		const el = node.closest('main');
		if (!el) return;
		scroller = el;
		const io = new IntersectionObserver(([e]) => (scrolled = !e.isIntersecting), { root: el });
		io.observe(node);
		return () => io.disconnect();
	}

	// One page per approach to the bottom: the observer only fires when the sentinel *enters* view, so
	// an appended page that pushes it back out is required before the next fetch. rootMargin starts
	// the fetch early enough that the content is usually there by the time you scroll to it.
	function sentinel(node: HTMLElement) {
		const io = new IntersectionObserver(([e]) => e.isIntersecting && loadMore(), {
			rootMargin: '400px 0px'
		});
		io.observe(node);
		return () => io.disconnect();
	}

	/**
	 * YouTube's "From the community" shelf is already account-personalized, but it isn't tied to what
	 * the user actually plays *in Limusic*. Swap its items for community playlists searched from
	 * their top artists, keeping the shelf's title and position. With no listening signal yet — or if
	 * the searches fail — YouTube's own items are left exactly as they came. Best-effort: this can
	 * never fail the page.
	 */
	async function cater(page: HomePage, params: string | null) {
		if (params) return; // a mood-filtered feed is the chip's, not the user's
		if (!page.sections.some((s) => s.kind === 'community')) return;
		const artists = (await api.topArtists(3).catch(() => [])).map((a) => a.name);
		if (!artists.length) return;
		const key = `community:${artists.join('|')}`;
		let items = getCached<BrowseItem[]>(key);
		if (!items) {
			const lists = await Promise.all(
				artists.map((a) => api.searchCards(a, 'playlists').catch(() => [] as BrowseItem[]))
			);
			items = interleave(lists, 20);
			if (!items.length) return;
			putCached(key, items);
		}
		if (selected !== params) return; // the user clicked away to a mood feed
		// Re-locate the shelf instead of patching the page we were handed: `home` has very likely moved
		// on while the searches ran (a revalidation, or the Forgotten favourites crawl appending pages).
		const idx = home?.sections.findIndex((s) => s.kind === 'community') ?? -1;
		if (idx < 0) return;
		home = { ...home!, sections: home!.sections.map((s, i) => (i === idx ? { ...s, items } : s)) };
	}

	// Chips only refresh when a response actually carries them (never blank the row mid-switch).
	$effect(() => {
		if (home?.chips?.length) chips = home.chips;
	});

	onMount(() => load(null));

	// On Repeat crosses its threshold while you listen, so re-check on every track change rather
	// than once per visit: sitting on home through your fifth song should be enough to see the tile.
	// The check is a local SQLite read, and `seedPick` is what actually decides.
	$effect(() => {
		playback.now?.videoId;
		seedOnRepeatPick();
	});

	// --- Spotify mode -------------------------------------------------------------------------
	// The grid of eight tiles at the top: what Jump back in holds, topped up from the library when
	// there is little history yet, so a new install still opens on something to play.
	const GRID = 8;
	const gridItems = $derived.by<BrowseItem[]>(() => {
		if (!spotifyMode.on) return [];
		const out: BrowseItem[] = recent.slice(0, GRID);
		const seen = new Set([...pinned, ...out.map((i) => i.id)]);
		for (const item of library.items) {
			if (out.length >= GRID) break;
			if (item.kind === 'song' || seen.has(item.id)) continue;
			seen.add(item.id);
			out.push(item);
		}
		return out;
	});
	// The user's pinned picks, as a shelf of their own (live library rows win, as on the grid, #67).
	const picks = $derived(spotifyMode.on ? personal.picks.map((p) => freshen(p, library.items)) : []);
	let picking = $state(false);

	const isActive = (item: BrowseItem) =>
		item.kind === 'song'
			? playback.now?.videoId === item.id
			: playback.queue.sourceId === item.id && !!playback.queue.items[playback.queue.currentIndex];
	let tileBusy = $state<string | null>(null);
	async function playTile(item: BrowseItem) {
		if (isActive(item)) return api.togglePause();
		if (tileBusy) return;
		tileBusy = item.id;
		try {
			await playItem(item);
		} finally {
			tileBusy = null;
		}
	}
	// A dead cover degrades to the placeholder, keyed by URL as Shortcuts does (#138).
	let tileFailed = $state<Record<string, boolean>>({});

	// The wash behind the top of the page takes the colour of the tile under the pointer, as
	// Spotify's does, and goes back to grey when it leaves the grid. Covers are read once and cached.
	let wash = $state<string | null>(null);
	let washFor: string | undefined;
	function tint(item: BrowseItem | null) {
		const url = item ? thumb(item.thumbnail, 120) : undefined;
		washFor = url;
		if (!url) return void (wash = null);
		artworkAccent(url).then((hex) => washFor === url && (wash = hex));
	}

	// Familiar artists as round artist cards. The same lookups FamiliarArtists makes (its play
	// counts, then each artist's page for the name and photo, shared with the artist route's
	// cache), fired once, and only while the section is on screen.
	let familiar = $state<{ items: BrowseItem[]; plays: Map<string, number> } | null>(null);
	let familiarAsked = false;
	async function loadFamiliar() {
		const top = (await api.topArtists(30).catch(() => []))
			.flatMap(({ id, plays }) => (id?.startsWith('UC') ? [{ id, plays }] : []))
			.slice(0, GRID);
		const pages = await Promise.all(
			top.map(async ({ id, plays }) => {
				const page = await artistPage(id);
				return page?.name ? { id, plays, page } : null;
			})
		);
		const found = pages.filter((p): p is NonNullable<typeof p> => !!p);
		familiar = {
			items: found.map(({ id, page }) => ({
				kind: 'artist',
				id,
				title: page.name!,
				thumbnail: page.avatar ?? page.thumbnail
			})),
			plays: new Map(found.map(({ id, plays }) => [id, plays]))
		};
	}
	$effect(() => {
		if (!spotifyMode.on || selected || hidden.has(FAMILIAR) || familiarAsked) return;
		familiarAsked = true;
		untrack(loadFamiliar);
	});

	// Live now, fetched as LiveNow does; nothing is drawn while none are on air.
	let liveItems = $state<BrowseItem[]>([]);
	let liveAsked = false;
	$effect(() => {
		if (!spotifyMode.on || selected || hidden.has(LIVE) || liveAsked) return;
		liveAsked = true;
		api.getLiveNow()
			.then((found) => (liveItems = found.map((i) => ({ ...i, live: true }))))
			.catch(() => {});
	});

	const spChip = (active: boolean) =>
		`h-8 shrink-0 cursor-pointer rounded-full px-3 text-sm transition-colors ${
			active ? 'bg-white text-black' : 'bg-white/[.07] text-white hover:bg-white/[.14]'
		}`;
</script>

{#snippet feedTail(count: number)}
	{#if moreError}
		<div class="p-3 text-center">
			<Button variant="outline" size="sm" onclick={loadMore} disabled={loadingMore}>
				{loadingMore ? t('common.loading') : t('common.try_again')}
			</Button>
		</div>
	{:else}
		<!-- The loader only while a page is actually in flight; the sentinel above it is what
		     triggers the fetch when it scrolls into range. -->
		<div class="flex flex-col gap-12" aria-busy={loadingMore}>
			<!-- Remounted per page: a page whose shelves home doesn't show leaves the sentinel
			     in view, and the observer only fires on entering it. -->
			{#key count}<div {@attach sentinel}></div>{/key}
			{#if loadingMore}<div class="flex justify-center py-10"><LimusicLoader /></div>{/if}
		</div>
	{/if}
{/snippet}

{#if spotifyMode.on}
<!-- Spotify's home: a colour wash behind the top, the sticky chip row, the grid of recent tiles,
     then every section as one row of square cards. Same feed, arrangement and loading as below. -->
<div class="relative isolate">
	<div class="pointer-events-none absolute inset-x-0 top-0 h-[400px]" {@attach watchScroll}></div>
	<div
		class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 bg-[linear-gradient(rgb(0_0_0/0.6),var(--background))] transition-colors duration-500"
		style:background-color={wash ?? '#535353'}
	></div>
	<div class="h-px" {@attach stickWatch}></div>
	<!-- Opaque once pinned so the feed scrolls under it, clear before that so the wash shows through. -->
	<div class="sticky top-0 z-20 flex h-16 items-center gap-2 px-6 {stuck ? 'bg-background' : ''}">
		{#if showChips}
			<div class="rail flex min-w-0 gap-2 overflow-x-auto">
				<button onclick={() => load(null)} class={spChip(!selected)}>{t('common.all')}</button>
				{#each chips as chip (chip.params)}
					<button
						onclick={() => load(selected === chip.params ? null : chip.params)}
						class={spChip(selected === chip.params)}
					>
						{chip.title}
					</button>
				{/each}
			</div>
		{:else if loading && personal.home.chips}
			<div class="flex min-w-0 gap-2 overflow-hidden" aria-hidden="true">
				{#each ['w-10', 'w-16', 'w-20', 'w-14', 'w-24'] as w, i (i)}
					<div class="h-8 shrink-0 rounded-full bg-white/[.07] {w}"></div>
				{/each}
			</div>
		{/if}
		<button
			onclick={() => (editing = true)}
			class="ml-1 flex h-8 shrink-0 cursor-pointer items-center gap-1.5 px-1 text-sm font-bold text-[#b3b3b3] transition-colors hover:text-white"
		>
			<HugeiconsIcon icon={DashboardSquareEditIcon} class="h-4 w-4" />
			{t('home.edit_home')}
		</button>
	</div>

	{#snippet spSkeletons(n: number)}
		{#each Array(n) as _, s (s)}
			<section class="flex flex-col gap-2" aria-hidden="true">
				<div class="my-1 h-6 w-48 rounded-full bg-white/[.07]"></div>
				<div
					class="-mx-3 grid auto-rows-[0] grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] grid-rows-[auto] overflow-hidden"
				>
					{#each Array(GRID) as _, i (i)}
						<div class="flex flex-col gap-2 p-3">
							<div class="aspect-square w-full rounded-md bg-white/[.07]"></div>
							<div class="mt-1 h-3.5 w-4/5 rounded-full bg-white/[.07]"></div>
							<div class="h-3 w-1/2 rounded-full bg-white/[.07]"></div>
						</div>
					{/each}
				</div>
			</section>
		{/each}
	{/snippet}

	{#snippet spGrid()}
		<!-- Two columns, four once the page is wide enough, measured on the page rather than the
		     window since the side panels take a share of it. -->
		<div class="@container">
			<div
				role="group"
				aria-label={t('home.jump_back_in')}
				class="grid grid-cols-2 gap-2 @min-[52rem]:grid-cols-4"
				onpointerleave={() => tint(null)}
			>
				{#each gridItems as item (item.id)}
					{@const active = isActive(item)}
					{@const playing = active && !playback.paused}
					<div class="group/tile relative" data-ctx>
						<div
							role="button"
							tabindex="0"
							onpointerenter={() => tint(item)}
							draggable="true"
							ondragstart={(e) => setDragItem(e, item)}
							onclick={() => openItem(item)}
							onkeydown={(e) => {
								if (e.target !== e.currentTarget) return;
								if (e.key === 'Enter' || e.key === ' ') {
									e.preventDefault();
									openItem(item);
								}
							}}
							title={item.title}
							class="flex h-12 cursor-pointer items-center gap-2 overflow-hidden rounded bg-white/10 pr-2 transition-colors hover:bg-white/20 @min-[52rem]:h-16 @min-[52rem]:gap-4"
						>
							<div class="relative aspect-square h-full shrink-0 overflow-hidden rounded-l bg-[#282828]">
								{#if item.id === api.ON_REPEAT_ID}
									<div class="flex h-full w-full items-center justify-center bg-primary/15 text-primary">
										<HugeiconsIcon icon={ListRestartIcon} class="h-1/2 w-1/2" />
									</div>
								{:else if item.thumbnail && !tileFailed[item.thumbnail]}
									<img
										src={thumb(item.thumbnail, 120)}
										alt=""
										class="h-full w-full object-cover"
										loading="lazy"
										draggable="false"
										onerror={() => (tileFailed = { ...tileFailed, [item.thumbnail!]: true })}
									/>
								{:else}
									<LogoMark class="absolute inset-0 m-auto size-1/2 text-white/20" />
								{/if}
							</div>
							<p class="min-w-0 flex-1 truncate text-sm font-bold text-white">{item.title}</p>
							<!-- Comes up on hover, and stays while the tile is what is playing. -->
							<SpPlayButton
								size="sm"
								{playing}
								busy={tileBusy === item.id}
								label={playing ? t('player.pause') : t('a11y.play_item', { title: item.title })}
								onclick={() => playTile(item)}
								class="shadow-[0_8px_8px_rgb(0_0_0/0.3)] {active || tileBusy === item.id
									? ''
									: 'opacity-0 focus-visible:shown group-hover/tile:shown'}"
							/>
						</div>
						<ItemMenu {item} triggerClass="sr-only" />
					</div>
				{/each}
			</div>
		</div>
	{/snippet}

	<div class="flex flex-col gap-6 px-6 pb-8 pt-2">
		{#if !selected}<SpRecapBanner />{/if}
		{#each visible as block (block.id)}
			{#if block.shelf}
				<SpShelf
					title={block.title}
					items={block.shelf.items}
					onMore={block.shelf.moreBrowseId ? () => showMore(block.shelf!) : undefined}
				/>
			{:else if block.key === RECENT}
				{#if gridItems.length}{@render spGrid()}{/if}
			{:else if block.key === SHORTCUTS}
				<!-- Its own heading rather than SpShelf's, whose title links to "Show all": here the
				     action beside it is adding a shortcut, not a page of more. Nothing when empty: any
				     card's menu pins one. -->
				{#if picks.length}
					<section class="flex flex-col gap-2">
						<div class="flex items-end justify-between gap-4">
							<h2 class="truncate text-2xl font-bold tracking-[-0.01em] text-white">{block.title}</h2>
							{#if picks.length < MAX_PICKS}
								<button
									class="shrink-0 cursor-pointer pb-1 text-sm font-bold text-[#b3b3b3] hover:underline"
									onclick={() => (picking = true)}
								>
									{t('common.add')}
								</button>
							{/if}
						</div>
						<SpShelf items={picks} />
					</section>
				{/if}
			{:else if block.key === FAMILIAR}
				{#if familiar && familiar.items.length >= 3}
					<SpShelf
						title={block.title}
						items={familiar.items}
						subtitle={(i) => t('library.play_count', { count: familiar?.plays.get(i.id) ?? 0 })}
					/>
				{/if}
			{:else if block.key === LIVE}
				{#if liveItems.length}<SpShelf title={block.title} items={liveItems} />{/if}
			{:else if forgotten}
				<SpShelf
					title={forgotten.title}
					items={forgotten.items}
					onMore={forgotten.moreBrowseId ? () => showMore(forgotten!) : undefined}
				/>
			{:else if seeking}
				{@render spSkeletons(1)}
			{/if}
		{/each}
		{#if !selected && !visible.length && home?.sections.length && !loading && !loadingMore && !seeking}
			<div class="flex flex-col items-center gap-4 py-20 text-center">
				<p class="max-w-sm text-base font-bold text-white">{t('home.all_hidden')}</p>
				{@render pill(t('home.edit_home'), () => (editing = true), false)}
			</div>
		{/if}
		{#if loading}
			{@render spSkeletons(3)}
		{:else if error}
			<ErrorState message={error} onRetry={() => load(selected)} />
		{:else if !home?.sections.length}
			<div class="flex flex-col items-center gap-4 py-20 text-center">
				<p class="max-w-sm text-base font-bold text-white">
					{auth.account?.signedIn ? t('home.feed_empty') : t('home.signed_out_hint')}
				</p>
				{#if auth.account?.signedIn}
					{@render pill(t('common.try_again'), () => load(selected), false)}
				{:else}
					{@render pill(t('common.sign_in_google'), () => api.loginWebview(), true)}
				{/if}
			</div>
		{:else if home.continuation}
			{@render feedTail(home.sections.length)}
		{/if}
	</div>
</div>

{#snippet pill(label: string, onclick: () => void, primary: boolean)}
	<button
		{onclick}
		class="h-12 cursor-pointer rounded-full px-8 text-base font-bold transition-[transform,background-color] {primary
			? 'bg-[#1ed760] text-black hover:bg-[#3be477]'
			: 'border border-[#7c7c7c] text-white hover:border-white'}"
	>
		{label}
	</button>
{/snippet}

{#if picking}
	<ShortcutPicker onclose={() => (picking = false)} />
{/if}
{:else}
<!-- isolate: the header's artwork canvas sits at -z-10 and must stay inside this page, above the
     window's background rather than behind it. -->
<div class="relative isolate">
	<div class="pointer-events-none absolute inset-x-0 top-0 h-[400px]" {@attach watchScroll}></div>
	<HomeHero />
	<!-- The feed's control row: Edit Home, then the mood chips. Sticky, so both
	     stay reachable while the feed scrolls under them instead of leaving with the header.
	     Always rendered, even with the chips switched off in Edit home: the button that switches them
	     back on lives here, so this row is the one part of the page that can't be hidden.
	     Opaque when pinned rather than blurred: a backdrop-filter repainting on every scroll frame
	     is the one thing WebKitGTK reliably chokes on. Under it, a short fade instead of a rule. -->
	<div class="h-px" {@attach stickWatch}></div>
	<div
		class="sticky top-0 z-20 flex items-start gap-2 px-6 py-2.5 transition-colors duration-200 {stuck
			? 'bg-background'
			: ''}"
	>
		<!-- Leads the row, ahead of the chips, and never scrolls away with them: the only way into
		     arranging home. An icon beside the chips (the tooltip names it); labelled once the chips
		     are switched off, when it is alone in the row and a bare glyph would say nothing.
		     Sized by the same padding and line height as a chip, plus its outline. Top-aligned with the
		     chips, not centred on the row: an overflowing chip row reserves 4px under itself for the
		     scrollbar, which put the button below them. -mt-px splits the outline's 2px. -->
		<button
			onclick={() => (editing = true)}
			title={chipRow ? t('home.edit_home') : undefined}
			aria-label={chipRow ? t('home.edit_home') : undefined}
			class="-mt-px flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border py-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground {chipRow
				? 'px-1.5'
				: 'pl-3 pr-3.5 text-sm font-medium'}"
		>
			<HugeiconsIcon icon={DashboardSquareEditIcon} class="h-5 w-5" />
			{#if !chipRow}{t('home.edit_home')}{/if}
		</button>
		<div class="min-w-0 flex-1">
			{#if showChips}
				<div class="rail flex gap-2 overflow-x-auto">
					<!-- An explicit "All" is the way out of a filter. Clicking the active chip again also
					     clears it, but nobody discovers that, and nothing else on screen says you're filtered. -->
					<button onclick={() => load(null)} class={chipClass(!selected)}>{t('common.all')}</button>
					{#each chips as chip (chip.params)}
						<button
							onclick={() => load(selected === chip.params ? null : chip.params)}
							class={chipClass(selected === chip.params)}
						>
							{chip.title}
						</button>
					{/each}
				</div>
			{:else if loading && personal.home.chips}
				<!-- Hold the chips' place on a cold load: they arrive with the feed. -->
				<div class="flex gap-2 overflow-hidden" aria-hidden="true">
					{#each ['w-10', 'w-16', 'w-20', 'w-14', 'w-24', 'w-16'] as w, i (i)}
						<Skeleton class="h-8 shrink-0 rounded-full {w}" />
					{/each}
				</div>
			{/if}
		</div>
		{#if stuck}
			<div
				class="pointer-events-none absolute inset-x-0 top-full h-5 bg-gradient-to-b from-background to-transparent"
			></div>
		{/if}
	</div>
	<div class="px-6 pb-8 pt-4">
		{#snippet shelfSkeletons(n: number)}
			{#each Array(n) as _, s (s)}
				<section aria-hidden="true">
					<Skeleton class="mb-4 h-6 w-44 rounded" />
					<div class="flex gap-2 overflow-hidden pb-2">
						{#each Array(6) as _, i (i)}
							<div class="w-40 shrink-0"><MediaCardSkeleton /></div>
						{/each}
					</div>
				</section>
			{/each}
		{/snippet}
		<!-- One ordered column, so the sections the app builds itself sit among YouTube's shelves
		     instead of above them, and a drag in Edit home can put any of them anywhere.
		     Space is the only thing between sections, no rules (#319), so it has to be generous:
		     any closer than gap-12 and a heading reads as the caption of the row above it. -->
		<div class="content-in flex flex-col gap-12">
			{#each visible as block (block.id)}
				{#if block.shelf}
					<Shelf
						title={block.title}
						items={block.shelf.items}
						queueAll={false}
						size={personal.home.cards}
						community={block.shelf.kind === 'community'}
						icon={block.shelf.kind === 'listen_again' ? IterationCcwIcon : undefined}
						onMore={block.shelf.moreBrowseId ? () => showMore(block.shelf!) : undefined}
					/>
				{:else if block.key === SHORTCUTS}
					<Shortcuts />
				{:else if block.key === RECENT}
					{#if recent.length}<RecentRail items={recent} />{/if}
				{:else if block.key === FAMILIAR}
					<FamiliarArtists />
				{:else if block.key === LIVE}
					<LiveNow />
				{:else if forgotten}
					<ForgottenFavourites
						section={forgotten}
						onMore={forgotten.moreBrowseId ? () => showMore(forgotten!) : undefined}
					/>
				{:else if seeking}
					<!-- Hold the slot open while the crawl runs, so landing the shelf doesn't shove the feed
					     down under the reader's cursor. -->
					<div aria-hidden="true">
						<Skeleton class="mb-4 h-6 w-52 rounded" />
						<div class="columns-1 gap-x-6 md:columns-2 xl:columns-3">
							{#each Array(15) as _, i (i)}
								<div class="break-inside-avoid"><TrackRowSkeleton /></div>
							{/each}
						</div>
					</div>
				{/if}
			{/each}
			{#if !selected && !visible.length && home?.sections.length && !loading && !loadingMore && !seeking}
				<!-- Everything switched off. Say so, and hand back the way in, rather than a blank page
				     under the chips that looks like a feed that failed to load. -->
				<div class="flex flex-col items-center gap-3 py-20 text-center">
					<HugeiconsIcon icon={ViewOffSlashIcon} class="h-8 w-8 text-muted-foreground/40" />
					<p class="max-w-sm text-sm text-muted-foreground">{t('home.all_hidden')}</p>
					<Button variant="outline" size="sm" onclick={() => (editing = true)}>
						{t('home.edit_home')}
					</Button>
				</div>
			{/if}
			{#if loading}
				{@render shelfSkeletons(3)}
			{:else if error}
				<ErrorState message={error} onRetry={() => load(selected)} />
			{:else if !home?.sections.length}
				<!-- A dead end needs a way out, not a sentence. Signed out, that's the sign-in that fills
				     this page; signed in, an empty feed is a bad response and retrying usually fixes it. -->
				<div class="flex flex-col items-center gap-3 py-20 text-center">
					<HugeiconsIcon icon={MusicNote01Icon} class="h-8 w-8 text-muted-foreground/40" />
					<p class="max-w-sm text-sm text-muted-foreground">
						{auth.account?.signedIn
							? t('home.feed_empty')
							: t('home.signed_out_hint')}
					</p>
					{#if auth.account?.signedIn}
						<Button variant="outline" size="sm" onclick={() => load(selected)}>{t('common.try_again')}</Button>
					{:else}
						<Button size="sm" onclick={() => api.loginWebview()}>{t('common.sign_in_google')}</Button>
					{/if}
				</div>
			{:else if home.continuation}
				{@render feedTail(home.sections.length)}
			{/if}
		</div>
	</div>
</div>
{/if}

<RecapPopup bind:open={recapPopup} />

{#if scrolled && !recapPopup}
	<!-- Clears the player bar when there is one. z-10 keeps it under the queue/lyrics overlays. -->
	<button
		transition:fade={{ duration: 150 }}
		onclick={() => scroller?.scrollTo({ top: 0, behavior: 'smooth' })}
		aria-label={t('a11y.back_to_top')}
		class="fixed right-6 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform {playback.now
			? 'bottom-24'
			: 'bottom-6'}"
	>
		<HugeiconsIcon icon={ArrowUpBigIcon} class="h-5 w-5" />
	</button>
{/if}

<HomeLayoutDialog bind:open={editing} sections={known} />
