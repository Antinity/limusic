<script lang="ts">
	// Spotify mode's left panel, in place of Sidebar.svelte: Your Library and nothing else. Home and
	// search live in the titlebar, settings in the account menu, as in Spotify. Playlists, saved
	// albums and followed artists share one list; chips narrow it, a menu sorts it and picks how
	// dense it is. Collapsed (or below lg) it is a column of covers.
	//
	// `expanded` is the same library spread over the page area (its expand button), drawn by the
	// layout over the page so the page keeps its place underneath: chips and the search beside them,
	// a grid of cards or a table with when each was last played. Filters, sort and search are shared
	// with the sidebar; the view is its own, as in Spotify. Going anywhere puts it away.
	import { page } from '$app/state';
	import { beforeNavigate } from '$app/navigation';
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import {
		SidebarLeftIcon,
		Add01Icon,
		Cancel01Icon,
		PinIcon,
		VolumeHighIcon,
		Search01Icon,
		ArrowExpand01Icon,
		ArrowShrink01Icon,
		PlayIcon,
		PauseIcon,
		ListRestartIcon,
		Menu01Icon,
		LeftToRightListBulletIcon,
		GridViewIcon,
		Tick02Icon,
		PlayListIcon,
		Download04Icon,
		Folder01Icon
	} from '@hugeicons/core-free-icons';
	import * as Popover from '$lib/components/ui/popover';
	import LogoMark from '../LogoMark.svelte';
	import LimusicLoader from '../LimusicLoader.svelte';
	import PlaylistMenu from '../PlaylistMenu.svelte';
	import { hrefFor, playItem } from '$lib/browse';
	import { ON_REPEAT_ID, togglePause, type BrowseItem } from '$lib/api';
	import { thumb } from '$lib/thumb';
	import { library, local, personal, playback, openNewPlaylist } from '$lib/player.svelte';
	import SpCard from './SpCard.svelte';
	import { mergeSaved, orderLibrary } from '$lib/personal';
	import { imp } from '$lib/import.svelte';
	import {
		LIB_COLLAPSED,
		LIB_MAX,
		libShown,
		resizeLibrary,
		setLibrary,
		sp,
		toggleLibrary,
		type LibFilter,
		type LibSort,
		type LibView
	} from '$lib/spotify.svelte';
	import SpResizer from './SpResizer.svelte';
	import { currentLocale, t } from '$lib/i18n.svelte';

	let { expanded = false }: { expanded?: boolean } = $props();

	const wide = $derived(expanded || libShown.open);
	const view = $derived(expanded ? sp.wideView : sp.view);
	const setView = (v: LibView) => setLibrary(expanded ? { wideView: v } : { view: v });
	const minimize = () => (sp.libExpanded = false);
	beforeNavigate(() => {
		if (expanded) minimize();
	});
	// Like Spotify's, Create keeps its label only while the header has room for it beside the name.
	const createLabel = $derived(expanded || (wide && sp.libWidth >= 340));
	// The width eases when the collapse button flips it, as a click should feel, but not while a
	// drag moves it: there it follows the pointer.
	let easing = $state(false);
	let easeTimer: ReturnType<typeof setTimeout> | undefined;
	function toggle() {
		clearTimeout(easeTimer);
		easing = true;
		toggleLibrary();
		easeTimer = setTimeout(() => (easing = false), 300);
	}

	const playlists = $derived(mergeSaved(personal, library.items, 'playlist'));
	const albums = $derived(mergeSaved(personal, library.albums, 'album'));
	// Artists the account follows and channels it subscribes to are one shelf in Spotify.
	const artists = $derived.by(() => {
		const all = mergeSaved(personal, [...library.artists, ...library.subscriptions], 'artist');
		const seen = new Set<string>();
		return all.filter((a) => !seen.has(a.id) && seen.add(a.id));
	});

	const KIND: Record<BrowseItem['kind'], () => string> = {
		playlist: () => t('common.playlist_singular'),
		album: () => t('common.album_singular'),
		artist: () => t('common.artist_singular'),
		song: () => t('common.song_singular')
	};
	/** "Playlist • Owner", "Album • Artist", "Artist". YouTube's subtitles carry counts and the kind
	 *  itself, which Spotify's don't. */
	function subtitleOf(item: BrowseItem): string {
		const kind = KIND[item.kind]();
		if (item.kind === 'artist') return kind;
		const rest = (item.subtitle ?? '')
			.split('•')
			.map((p) => p.trim())
			.filter((p) => p && !/\d/.test(p) && p.toLowerCase() !== kind.toLowerCase());
		return [kind, ...rest].join(' • ');
	}
	/** The creator, for sorting by it: the subtitle's first part that isn't a count or the kind. */
	const creatorOf = (item: BrowseItem) => subtitleOf(item).split(' • ')[1] ?? '';

	const rows = $derived.by(() => {
		const f: LibFilter = sp.filter;
		let list =
			f === 'playlist'
				? playlists
				: f === 'album'
					? albums
					: f === 'artist'
						? artists
						: f === 'local'
							? [...local.albums, ...local.artists]
							: [...playlists, ...albums, ...artists];
		const q = sp.query.trim().toLowerCase();
		if (q) list = list.filter((i) => `${i.title} ${i.subtitle ?? ''}`.toLowerCase().includes(q));
		switch (sp.sort) {
			case 'recents':
				return orderLibrary(list, personal);
			case 'alpha':
				return [...list].sort((a, b) => a.title.localeCompare(b.title));
			case 'creator':
				return [...list].sort((a, b) => creatorOf(a).localeCompare(creatorOf(b)) || a.title.localeCompare(b.title));
			default:
				return list;
		}
	});

	// The playlist the queue is playing from: green title and a speaker, as in Spotify. Not once
	// autoplay has moved past its end.
	const playingFrom = $derived.by(() => {
		const q = playback.queue;
		const current = q.items[q.currentIndex];
		return current && !current.autoplay ? q.sourceId : null;
	});
	const isOpen = (item: BrowseItem) => page.url.pathname === hrefFor(item);

	let starting = $state<string | null>(null);
	async function playRow(item: BrowseItem) {
		if (starting) return;
		if (playingFrom === item.id) return togglePause();
		starting = item.id;
		try {
			await playItem(item);
		} finally {
			starting = null;
		}
	}

	let searching = $state(false);
	let searchEl = $state<HTMLInputElement | null>(null);
	function openSearch() {
		searching = true;
		queueMicrotask(() => searchEl?.focus());
	}
	function closeSearch() {
		if (sp.query) return;
		searching = false;
	}

	let createOpen = $state(false);
	let sortOpen = $state(false);

	// Music on this computer gets a chip of its own, as Spotify's Local Files, once there is some.
	const hasLocal = $derived(local.folders.length > 0 || local.songs.length > 0);
	const CHIPS = $derived<{ id: Exclude<LibFilter, null>; label: () => string }[]>([
		{ id: 'playlist', label: () => t('common.playlists') },
		{ id: 'artist', label: () => t('common.artists') },
		{ id: 'album', label: () => t('common.albums') },
		...(hasLocal ? [{ id: 'local' as const, label: () => t('spotify.local_files') }] : [])
	]);
	const SORTS: { id: LibSort; label: () => string }[] = [
		{ id: 'recents', label: () => t('spotify.sort_recents') },
		{ id: 'added', label: () => t('spotify.sort_added') },
		{ id: 'alpha', label: () => t('spotify.sort_alpha') },
		{ id: 'creator', label: () => t('spotify.sort_creator') }
	];
	const VIEWS: { id: LibView; label: () => string; icon: typeof Menu01Icon }[] = [
		{ id: 'compact', label: () => t('spotify.view_compact'), icon: Menu01Icon },
		{ id: 'list', label: () => t('spotify.view_list'), icon: LeftToRightListBulletIcon },
		{ id: 'grid', label: () => t('spotify.view_grid'), icon: GridViewIcon }
	];
	const sortLabel = $derived(SORTS.find((s) => s.id === sp.sort)!.label());
	const viewIcon = $derived(VIEWS.find((v) => v.id === view)!.icon);

	// "Played": how long since it last played here, as Spotify's column reads ("3 days ago").
	const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
		['year', 31536e6],
		['month', 2592e6],
		['week', 6048e5],
		['day', 864e5],
		['hour', 36e5],
		['minute', 6e4]
	];
	const fmt = $derived(new Intl.RelativeTimeFormat(currentLocale.id, { numeric: 'auto' }));
	function playedAgo(item: BrowseItem): string {
		const at = personal.recent[item.id]?.at;
		if (!at) return '';
		const ms = Date.now() - at;
		for (const [unit, size] of UNITS) if (ms >= size) return fmt.format(-Math.floor(ms / size), unit);
		return fmt.format(0, 'minute');
	}
</script>

{#snippet cover(item: BrowseItem, size: string)}
	<div
		class="relative shrink-0 overflow-hidden bg-[#282828] {size} {item.kind === 'artist'
			? 'rounded-full'
			: 'rounded-[4px]'}"
	>
		{#if item.id === ON_REPEAT_ID}
			<div class="flex h-full w-full items-center justify-center bg-primary/15 text-primary">
				<HugeiconsIcon icon={ListRestartIcon} class="h-1/2 w-1/2" />
			</div>
		{:else if item.thumbnail}
			<img src={thumb(item.thumbnail, 120)} alt="" class="h-full w-full object-cover" loading="lazy" draggable="false" />
		{:else}
			<LogoMark class="absolute inset-0 m-auto size-3/4 text-white/20" />
		{/if}
	</div>
{/snippet}

{#snippet chips()}
	<!-- Filter chips. Picking one puts a clear chip in front of it, as Spotify does. -->
	<div class="flex flex-wrap items-center gap-2 pt-2" role="group" aria-label={t('spotify.your_library')}>
		{#if sp.filter}
			<button
				class="flex size-8 cursor-pointer items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/15"
				onclick={() => (sp.filter = null)}
				aria-label={t('spotify.clear_filter')}
			>
				<HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
			</button>
		{/if}
		{#each CHIPS.filter((c) => !sp.filter || c.id === sp.filter) as chip (chip.id)}
			<button
				class="h-8 cursor-pointer rounded-full px-3 text-sm transition-colors {sp.filter === chip.id
					? 'bg-white text-black'
					: 'bg-white/[0.07] text-white hover:bg-white/[0.14]'}"
				aria-pressed={sp.filter === chip.id}
				onclick={() => (sp.filter = sp.filter === chip.id ? null : chip.id)}
			>
				{chip.label()}
			</button>
		{/each}
	</div>
{/snippet}

{#snippet searchSort()}
	<div class="flex min-w-0 items-center gap-2 {expanded ? 'shrink-0' : 'flex-1 justify-between'}">
		{#if searching || sp.query || expanded}
			<div class="flex h-8 min-w-0 items-center gap-2 rounded-[4px] bg-white/10 px-2 text-white {expanded ? 'w-56' : 'flex-1'}">
				<HugeiconsIcon icon={Search01Icon} class="h-4 w-4 shrink-0 text-[#b3b3b3]" />
				<input
					bind:this={searchEl}
					bind:value={sp.query}
					onblur={closeSearch}
					onkeydown={(e) => {
						if (e.key === 'Escape') {
							sp.query = '';
							searching = false;
						}
					}}
					placeholder={t('spotify.search_library')}
					aria-label={t('spotify.search_library')}
					class="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#b3b3b3]"
				/>
			</div>
		{:else}
			<button
				class="flex size-8 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] transition hover:bg-[#1f1f1f] hover:text-white"
				onclick={openSearch}
				aria-label={t('spotify.search_library')}
				title={t('spotify.search_library')}
			>
				<HugeiconsIcon icon={Search01Icon} class="h-4 w-4" />
			</button>
		{/if}
		<Popover.Root bind:open={sortOpen}>
			<Popover.Trigger
				class="flex h-8 shrink-0 cursor-pointer items-center gap-2 text-sm text-[#b3b3b3] transition hover:text-white"
			>
				{sortLabel}
				<HugeiconsIcon icon={viewIcon} class="h-4 w-4" />
			</Popover.Trigger>
			<Popover.Content side="bottom" align="end" class="w-52 gap-0 p-1">
				<p class="px-3 pb-1 pt-2 text-[11px] font-bold text-[#b3b3b3]">{t('spotify.sort_by')}</p>
				{#each SORTS as s (s.id)}
					<button
						class="flex h-10 w-full cursor-pointer items-center justify-between rounded-[2px] px-3 text-sm hover:bg-white/10 {sp.sort ===
						s.id
							? 'text-primary'
							: 'text-white/90'}"
						onclick={() => setLibrary({ sort: s.id })}
					>
						{s.label()}
						{#if sp.sort === s.id}<HugeiconsIcon icon={Tick02Icon} class="h-4 w-4" />{/if}
					</button>
				{/each}
				<div class="mx-1 my-1 h-px bg-white/10"></div>
				<p class="px-3 pb-1 pt-2 text-[11px] font-bold text-[#b3b3b3]">{t('spotify.view_as')}</p>
				<div class="flex gap-1 px-2 pb-2">
					{#each VIEWS as v (v.id)}
						<button
							class="flex size-8 cursor-pointer items-center justify-center rounded-[4px] {view === v.id
								? 'bg-white/10 text-primary'
								: 'text-[#b3b3b3] hover:bg-white/10 hover:text-white'}"
							aria-pressed={view === v.id}
							aria-label={v.label()}
							title={v.label()}
							onclick={() => setView(v.id)}
						>
							<HugeiconsIcon icon={v.icon} class="h-4 w-4" />
						</button>
					{/each}
				</div>
			</Popover.Content>
		</Popover.Root>
	</div>
{/snippet}

<!-- The cover's play button: Spotify's black wash over the art, on hover or while it is the one
     playing and paused under the pointer. -->
{#snippet playOver(item: BrowseItem, round: boolean)}
		<button
			class="absolute inset-0 flex cursor-pointer items-center justify-center bg-black/50 text-white {round
				? 'rounded-full'
				: 'rounded-[4px]'} {starting === item.id ? 'visible' : 'invisible group-hover/row:visible group-focus-within/row:visible'}"
			disabled={starting === item.id}
			aria-label={playingFrom === item.id && !playback.paused
				? t('player.pause')
				: t('a11y.play_item', { title: item.title })}
			onclick={(e) => {
				e.preventDefault();
				e.stopPropagation();
				playRow(item);
			}}
		>
			{#if starting === item.id}
				<LimusicLoader class="size-6 text-white" />
			{:else}
				<HugeiconsIcon
					icon={PlayIcon}
					altIcon={PauseIcon}
					showAlt={playingFrom === item.id && !playback.paused}
					class="h-5 w-5 fill-current"
				/>
			{/if}
		</button>
{/snippet}

<svelte:window onkeydown={(e) => expanded && e.key === 'Escape' && !e.defaultPrevented && minimize()} />

<!-- The box the resizer hangs off: it sits in the gutter to the panel's right, so the panel's own
     clipping can't hold it. The gutter itself is this box's margin. Expanded, it is laid over the
     page instead (layout.css, `[data-sp-expanded]`). -->
<div
	data-sp-expanded={expanded ? '' : undefined}
	data-beside={expanded && playback.now ? '' : undefined}
	class={expanded
		? 'absolute inset-y-0 left-0 z-30 flex'
		: `relative mr-2 flex h-full shrink-0 ${easing ? 'transition-[width] duration-300 ease-[cubic-bezier(0.3,0,0,1)]' : ''}`}
	style:width={expanded ? undefined : `${libShown.width}px`}
>
<aside
	data-sp-library
	class="flex h-full w-full flex-col overflow-hidden rounded-lg bg-[#121212] text-[#b3b3b3]"
	aria-label={t('spotify.your_library')}
>
	<header class="group/hdr flex shrink-0 flex-col gap-2 {wide ? 'px-4 pt-4 pb-2' : 'items-center px-2 pt-4 pb-2'}">
		<div class="flex items-center {wide ? 'justify-between' : 'flex-col gap-2'}">
			<!-- Open, the name is the collapse button and its icon comes in on hover, as Spotify's;
			     collapsed, the icon alone opens it again. -->
			<button
				class="flex h-8 min-w-0 cursor-pointer items-center rounded-full text-[#b3b3b3] transition-colors duration-200 hover:text-white {wide
					? ''
					: 'size-12 justify-center hover:bg-[#1f1f1f]'}"
				onclick={expanded ? minimize : toggle}
				title={expanded ? t('spotify.minimize_library') : wide ? t('spotify.collapse_library') : t('spotify.open_library')}
				aria-label={expanded ? t('spotify.minimize_library') : wide ? t('spotify.collapse_library') : t('spotify.open_library')}
				aria-expanded={wide}
			>
				{#if wide}
					<!-- Open, the icon slides in from nothing and pushes the name over, as Spotify's. -->
					<span
						class="flex w-0 shrink-0 overflow-hidden opacity-0 transition-[width,margin,opacity] duration-200 ease-[cubic-bezier(0.3,0,0,1)] group-hover/hdr:mr-1 group-hover/hdr:w-6 group-hover/hdr:opacity-100 group-focus-within/hdr:mr-1 group-focus-within/hdr:w-6 group-focus-within/hdr:opacity-100"
					>
						<HugeiconsIcon icon={SidebarLeftIcon} strokeWidth={2} class="h-6 w-6 shrink-0" />
					</span>
				{:else}
					<HugeiconsIcon icon={SidebarLeftIcon} strokeWidth={2} class="h-6 w-6 shrink-0" />
				{/if}
				{#if wide}
					<h1 class="truncate whitespace-nowrap text-base font-bold text-white">{t('spotify.your_library')}</h1>
				{/if}
			</button>
			<div class="flex items-center gap-2 {wide ? '' : 'flex-col'}">
				<Popover.Root bind:open={createOpen}>
					<Popover.Trigger
						class="flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#1f1f1f] text-sm font-bold text-white transition hover:bg-[#2a2a2a] {createLabel
							? 'px-4'
							: 'w-8 justify-center'}"
						aria-label={t('spotify.create')}
						title={t('spotify.create')}
					>
						<HugeiconsIcon icon={Add01Icon} strokeWidth={2.4} class="h-4 w-4" />
						{#if createLabel}{t('spotify.create')}{/if}
					</Popover.Trigger>
					<Popover.Content side="bottom" align="start" class="w-80 gap-0 p-1">
						{#each [{ icon: PlayListIcon, title: t('spotify.create_playlist'), desc: t('spotify.create_playlist_desc'), run: () => openNewPlaylist() }, { icon: Download04Icon, title: t('spotify.create_import'), desc: t('spotify.create_import_desc'), run: () => (imp.open = true) }] as opt (opt.title)}
							<button
								class="flex w-full cursor-pointer items-center gap-3 rounded-[4px] p-3 text-left hover:bg-white/10"
								onclick={() => {
									createOpen = false;
									opt.run();
								}}
							>
								<span class="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#3e3e3e] text-white">
									<HugeiconsIcon icon={opt.icon} class="h-6 w-6" />
								</span>
								<span class="min-w-0">
									<span class="block text-base font-bold text-white">{opt.title}</span>
									<span class="block text-sm text-[#b3b3b3]">{opt.desc}</span>
								</span>
							</button>
						{/each}
					</Popover.Content>
				</Popover.Root>
				{#if wide}
					<button
						class="flex size-8 cursor-pointer items-center justify-center rounded-full text-[#b3b3b3] transition hover:bg-[#1f1f1f] hover:text-white"
						onclick={() => (expanded ? minimize() : (sp.libExpanded = true))}
						title={expanded ? t('spotify.minimize_library') : t('spotify.full_library')}
						aria-label={expanded ? t('spotify.minimize_library') : t('spotify.full_library')}
					>
						<HugeiconsIcon icon={ArrowExpand01Icon} altIcon={ArrowShrink01Icon} showAlt={expanded} class="h-4 w-4" />
					</button>
				{/if}
			</div>
		</div>

		{#if wide && !expanded}
			{@render chips()}
		{:else if expanded}
			<!-- Expanded, the chips and the search and sort share a row, as in Spotify. -->
			<div class="flex items-center justify-between gap-4 pt-2">
				{@render chips()}
				{@render searchSort()}
			</div>
		{/if}
	</header>

	{#if wide && !expanded}
		<div class="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-1">
			{@render searchSort()}
		</div>
	{/if}

	<!-- `relative z-0`: its own stacking context keeps the scrollbar on screen on WebKitGTK while a
	     row's hover controls appear (#420). -->
	<div class="relative z-0 min-h-0 flex-1 overflow-y-auto {wide ? 'px-2 pb-2' : 'px-2 pb-2'}">
		{#if !rows.length && sp.query}
			<p class="px-4 py-6 text-center text-sm text-white">{t('spotify.no_results', { query: sp.query })}</p>
		{:else if expanded && view === 'grid'}
			<!-- Spotify's cards, green play button and all. -->
			<div class="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] px-2">
				{#each rows as item (item.kind + item.id)}
					<SpCard {item} subtitle={subtitleOf(item)} />
				{/each}
			</div>
		{:else if expanded}
			<!-- The table: title, then when it last played. Compact drops the covers to a line each. -->
			<div class="px-2" role="table" aria-label={t('spotify.your_library')}>
				<div
					class="sticky top-0 z-10 mb-2 grid grid-cols-[minmax(0,2.8fr)_minmax(0,1fr)] items-center gap-4 border-b border-white/10 bg-[#121212] px-4 py-2 text-sm text-[#b3b3b3]"
					role="row"
				>
					<span role="columnheader">{t('columns.title')}</span>
					<span role="columnheader" class="text-right">{t('spotify.played')}</span>
				</div>
				{#each rows as item (item.kind + item.id)}
					{@const current = playingFrom === item.id}
					<div class="group/row relative" data-ctx role="row">
						<a
							href={hrefFor(item)}
							class="grid grid-cols-[minmax(0,2.8fr)_minmax(0,1fr)] items-center gap-4 rounded-md px-2 hover:bg-white/10 {view === 'compact'
								? 'h-8'
								: 'h-16'} {isOpen(item) ? 'bg-white/10' : ''}"
						>
							<span class="flex min-w-0 items-center gap-3" role="cell">
								{#if view === 'list'}
									<span class="relative">
										{@render cover(item, 'size-12')}
										{@render playOver(item, item.kind === 'artist')}
									</span>
								{/if}
								<span class="min-w-0 {view === 'compact' ? 'flex items-baseline gap-1' : ''}">
									<span class="block truncate text-base {current ? 'text-primary' : 'text-white'} {view === 'compact' ? 'text-sm' : ''}">{item.title}</span>
									<span class="block truncate text-sm text-[#b3b3b3]">{view === 'compact' ? `• ${KIND[item.kind]()}` : subtitleOf(item)}</span>
								</span>
							</span>
							<span class="truncate pr-2 text-right text-sm text-[#b3b3b3] group-hover/row:text-white" role="cell">{playedAgo(item)}</span>
						</a>
						<PlaylistMenu {item} showPin={item.kind === 'playlist'} triggerClass="sr-only" />
					</div>
				{/each}
			</div>
		{:else if !wide}
			{#each rows as item (item.kind + item.id)}
				<div class="group/row relative flex justify-center" data-ctx>
					<a
						href={hrefFor(item)}
						title={item.title}
						class="flex rounded-md p-2 hover:bg-white/[0.07] {isOpen(item) ? 'bg-white/10' : ''}"
					>
						<div class="relative">
							{@render cover(item, 'size-12')}
							{@render playOver(item, item.kind === 'artist')}
						</div>
					</a>
					<PlaylistMenu {item} showPin={item.kind === 'playlist'} triggerClass="sr-only" />
				</div>
			{/each}
		{:else if view === 'grid'}
			<div class="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-1">
				{#each rows as item (item.kind + item.id)}
					<div class="group/row relative" data-ctx>
						<a
							href={hrefFor(item)}
							title={item.title}
							class="flex flex-col gap-2 rounded-md p-2 hover:bg-white/[0.07] {isOpen(item) ? 'bg-white/10' : ''}"
						>
							<div class="relative">
								{@render cover(item, 'aspect-square w-full')}
								{@render playOver(item, item.kind === 'artist')}
							</div>
							<div class="min-w-0">
								<p class="truncate text-sm {playingFrom === item.id ? 'text-primary' : 'text-white'}">{item.title}</p>
								<p class="truncate text-xs text-[#b3b3b3]">{subtitleOf(item)}</p>
							</div>
						</a>
						<PlaylistMenu {item} showPin={item.kind === 'playlist'} triggerClass="sr-only" />
					</div>
				{/each}
			</div>
		{:else}
			{#if hasLocal && !sp.query && (!sp.filter || sp.filter === 'local')}
				<!-- Every local song in one place, pinned at the top as Spotify's Local Files is. -->
				<a
					href="/library?tab=local"
					class="flex items-center gap-3 rounded-md hover:bg-white/[0.07] {view === 'compact' ? 'h-8 px-2' : 'h-16 p-2'} {page.url.pathname === '/library' && page.url.searchParams.get('tab') === 'local'
						? 'bg-white/10'
						: ''}"
				>
					{#if view === 'list'}
						<span class="flex size-12 shrink-0 items-center justify-center rounded-[4px] bg-[linear-gradient(135deg,#1e3264,#1ed760)] text-white">
							<HugeiconsIcon icon={Folder01Icon} class="h-6 w-6" />
						</span>
					{/if}
					<span class="min-w-0 flex-1">
						<span class="block truncate text-base text-white">{t('spotify.local_files')}</span>
						{#if view === 'list'}
							<span class="flex items-center gap-1 text-sm text-[#b3b3b3]">
								<HugeiconsIcon icon={PinIcon} class="h-3 w-3 shrink-0 fill-current text-primary" />
								<span class="truncate">{t('spotify.local_files_count', { count: local.songs.length })}</span>
							</span>
						{/if}
					</span>
				</a>
			{/if}
			{#each rows as item (item.kind + item.id)}
				{@const current = playingFrom === item.id}
				{@const pinned = personal.pins.includes(item.id)}
				<div class="group/row relative" data-ctx>
					<a
						href={hrefFor(item)}
						title={item.title}
						class="flex items-center gap-3 rounded-md pr-9 hover:bg-white/[0.07] {view === 'compact'
							? 'h-8 px-2'
							: 'h-16 p-2'} {isOpen(item) ? 'bg-white/10 hover:bg-white/[0.14]' : ''}"
					>
						{#if view === 'list'}
							<div class="relative">
								{@render cover(item, 'size-12')}
								{@render playOver(item, item.kind === 'artist')}
							</div>
						{/if}
						<div class="min-w-0 flex-1 {view === 'compact' ? 'flex items-baseline gap-1' : ''}">
							<p class="truncate text-base {current ? 'text-primary' : 'text-white'} {view === 'compact' ? 'shrink-0 text-sm max-w-[70%]' : ''}">
								{item.title}
							</p>
							<p class="flex min-w-0 items-center gap-1 text-sm text-[#b3b3b3]">
								{#if pinned}<HugeiconsIcon icon={PinIcon} class="h-3 w-3 shrink-0 fill-current text-primary" />{/if}
								<span class="truncate">{view === 'compact' ? `• ${KIND[item.kind]()}` : subtitleOf(item)}</span>
							</p>
						</div>
					</a>
					{#if current && !playback.paused}
						<span class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-primary">
							<HugeiconsIcon icon={VolumeHighIcon} class="h-4 w-4" />
						</span>
					{/if}
					<PlaylistMenu {item} showPin={item.kind === 'playlist'} triggerClass="sr-only" />
				</div>
			{:else}
				{#if library.loading}
					<p class="px-3 py-2 text-xs text-[#b3b3b3]">{t('common.loading')}</p>
				{/if}
			{/each}
		{/if}
	</div>
</aside>
{#if !expanded}
<SpResizer
	edge="end"
	value={libShown.width}
	min={LIB_COLLAPSED}
	max={LIB_MAX}
	label={t('spotify.resize_library')}
	onresize={resizeLibrary}
/>
{/if}
</div>
