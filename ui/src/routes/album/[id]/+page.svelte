<script lang="ts">
    import { page } from "$app/state";
    import { goto } from "$app/navigation";
    import { HugeiconsIcon } from "@hugeicons/svelte";
    import {
        PlayIcon,
        MoreVerticalIcon,
        ArrowDown01Icon,
        PlayListAddIcon,
        Radio02Icon,
        ArrowUpNarrowWideIcon,
        ArrowDownWideNarrowIcon,
        DashboardSquare02Icon,
        Share08Icon,
        BookmarkAdd02Icon,
        BookmarkCheck02Icon,
        MoreHorizontalIcon,
        PlusSignCircleIcon,
        Tick02Icon,
        Search01Icon,
        Cancel01Icon,
    } from "@hugeicons/core-free-icons";
    import { spotifyMode } from "$lib/spotify.svelte";
    import SpEntityHeader from "$lib/components/spotify/SpEntityHeader.svelte";
    import SpStickyBar from "$lib/components/spotify/SpStickyBar.svelte";
    import SpPlayButton from "$lib/components/spotify/SpPlayButton.svelte";
    import SpShelf from "$lib/components/spotify/SpShelf.svelte";
    import { cn } from "$lib/utils";
    import TrackRow from "$lib/components/TrackRow.svelte";
    import TrackColumns, { chosen } from "$lib/components/TrackColumns.svelte";
    import { availableColumns, fitColumns } from "$lib/trackcolumns";
    import TrackSelectionBar from "$lib/components/TrackSelectionBar.svelte";
    import TrackSelectButton from "$lib/components/TrackSelectButton.svelte";
    import { trackSelection } from "$lib/selection.svelte";
    import TrackFilter, {
        filterTracks,
    } from "$lib/components/TrackFilter.svelte";
    import LimusicLoader from "$lib/components/LimusicLoader.svelte";
    import Shelf from "$lib/components/Shelf.svelte";
    import ErrorState from "$lib/components/ErrorState.svelte";
    import ArtistLine from "$lib/components/ArtistLine.svelte";
    import ShuffleMark from "$lib/components/ShuffleMark.svelte";
    import ShuffleMenu from "$lib/components/ShuffleMenu.svelte";
    import ExplicitIcon from "$lib/components/ExplicitIcon.svelte";
    import * as api from "$lib/api";
    import type { AlbumPage, BrowseItem, SongItem } from "$lib/api";
    import {
        addPick,
        openShare,
        auth,
        enqueue,
        isSaved,
        playback,
        openAddManyToPlaylist,
        playFrom,
        playingFrom,
        shuffleFrom,
        shuffleModeFor,
        startRadio,
        toast,
        noteLibrary,
        toggleSaved,
    } from "$lib/player.svelte";
    import { getCached, putCached } from "$lib/pagecache";
    import { thumb } from "$lib/thumb";
    import { anchorMenu, fitMenu, NO_ANCHOR, toBody } from "$lib/menu";
    import { t } from "$lib/i18n.svelte";

    let album = $state<AlbumPage | null>(null);
    let loading = $state(true);
    let error = $state<string | null>(null);
    let expanded = $state(false);
    // ⋯ options menu, `fixed` and anchored under the button so the header can't clip it.
    let menuOpen = $state(false);
    let anchor = $state(NO_ANCHOR);

    function openMenu(e: MouseEvent) {
        anchor = anchorMenu(e);
        menuOpen = true;
    }
    // Header filter box: matches title / artist / album.
    let query = $state("");

    const id = $derived(page.params.id ?? "");
    // The rows actually on screen. Identical to `album.items` with no query typed.
    const shown = $derived(filterTracks(album?.items ?? [], query));
    const selection = trackSelection(() => album?.items ?? [], () => shown, () => `${auth.epoch}:${id}`);
    // The optional columns (`TrackColumns`). Album is never one here: every row would repeat the title.
    const availCols = $derived(availableColumns(album?.items ?? [], true));
    let listPx = $state(0);
    const cols = $derived(fitColumns(availCols.filter((c) => chosen.list.includes(c)), listPx));
    // A local album has no YouTube playlist behind it: nothing to save or add to a playlist.
    // Playing, shuffling and Shortcuts all work exactly the same.
    const isLocal = $derived(api.isLocalId(id));
    const nowId = $derived(playback.now?.videoId);

    async function load(aid: string) {
        const key = `album:${aid}`;
        const hit = getCached<AlbumPage>(key);
        if (hit) {
            album = hit;
            loading = false;
        } else {
            loading = true;
            album = null;
        }
        error = null;
        expanded = false;
        query = "";
        spSearchOpen = false;
        try {
            const fresh = await api.getAlbum(aid);
            if (aid !== id) return; // superseded by navigation — drop the stale response
            // YouTube took this album down and re-released it (#797): open the new one at its own
            // address, so saving, sharing and Recently played all get the id that still works.
            if (fresh.movedTo) {
                putCached(`album:${fresh.movedTo}`, fresh);
                await goto(`/album/${encodeURIComponent(fresh.movedTo)}`, { replaceState: true });
                return;
            }
            album = fresh;
            putCached(key, fresh);
        } catch (e) {
            if (aid !== id) return;
            if (!hit) error = String(e);
        } finally {
            if (aid === id) loading = false;
        }
    }

    $effect(() => {
        if (id) load(id);
    });

    // A local track deleted off disk vanishes from the open page too, header count included: the
    // page is rebuilt from SQLite (already pruned) rather than patched, so nothing can go stale.
    // An album whose last file is gone has no page left to show — step back to the library.
    $effect(() => {
        const un = api.onLocalChanged(async (removed) => {
            const a = album;
            if (!isLocal || !a) return;
            const gone = new Set(removed);
            const items = a.items.filter((i) => !gone.has(i.video_id));
            if (items.length === a.items.length) return; // not this album
            a.items = items; // the row goes now; the refetch below repairs the header counts
            await load(id);
            if (!album?.items.length) goto("/library?tab=local");
        });
        return () => un.then((f) => f());
    });

    // This album as a card, for the sidebar's last-played sort and the Shortcuts grid.
    const asItem = (): BrowseItem => ({
        // A local artist opens this route too — it stays an artist on the Shortcuts grid, so the
        // tile keeps its circle (see browse.ts `hrefFor`).
        kind: id.startsWith(api.LOCAL_ARTIST_PREFIX) ? "artist" : "album",
        id,
        title: album?.title ?? "Album",
        subtitle: album?.artist,
        thumbnail: album?.thumbnail,
        // Recently played keeps this object as the card it draws, so without the flag an album
        // played from its own page would lose the mark it has everywhere else.
        explicit: album?.explicit,
    });

    // `start` indexes the rows on screen, which a filter narrows. The queue is always the whole
    // album: the search box finds a track, it doesn't decide what plays after it, so playing a
    // match has to leave the same queue behind as scrolling to that row would.
    function playAll(start: number | null) {
        if (!album) return;
        const at = start === null ? null : album.items.indexOf(shown[start]);
        playFrom(asItem(), album.items, at === -1 ? null : at, album.playlistId);
    }
    function radio() {
        if (!album?.playlistId) return;
        menuOpen = false;
        startRadio("playlist", album.playlistId, album.title);
    }
    // Dynamic shuffle draws on the album's audio playlist radio; a local album has none.
    const dynamicOffered = $derived(!isLocal && !!album?.playlistId);
    const shuffleMode = $derived(shuffleModeFor(album?.playlistId));
    function shuffle(mode: "on" | "dynamic") {
        if (!album?.items.length) return;
        menuOpen = false;
        // Real order + shuffle flag — the backend shuffles (fresh each time, restorable).
        if (dynamicOffered) shuffleFrom(mode, asItem(), album.items, album.playlistId);
        // No menu here, so the button keeps meaning "shuffle this from the top", playing or not.
        else playFrom(asItem(), album.items, null, album.playlistId, true);
    }
    // Saved on YouTube (signed in) or on this machine (signed out, and anything saved before the
    // user ever signed in). The button reads both, so a local save can't show as "Save to library"
    // while its tile sits in the library.
    const savedHere = $derived(isSaved(id));
    const inLibrary = $derived((album?.inLibrary ?? false) || savedHere);

    // Signed in, saving an album is a "like" on its audio playlist: optimistic, the button flips now
    // and reverts if YouTube rejects it (mutating `album` updates the page cache, which holds this
    // same object). Signed out there is nobody to tell, so it goes in the local library instead.
    let savingLibrary = $state(false);
    async function toggleLibrary() {
        const a = album;
        if (!a || savingLibrary) return;
        const next = !inLibrary;
        if (!auth.account?.signedIn || !a.playlistId) {
            toggleSaved(asItem());
            toast.success(next ? t('library.saved_to_library') : t('toasts.removed_from_library'));
            return;
        }
        // Signed in: YouTube owns it from here. The local row is kept in step rather than dropped,
        // so a card's ⋯ menu elsewhere shows the album as being in the library (and it still renders
        // offline); `noteLibrary` flags it synced, so nothing offers a local-only removal.
        if (a.inLibrary === next) {
            noteLibrary(asItem(), next);
            toast.success(next ? t('library.saved_to_library') : t('toasts.removed_from_library'));
            return; // YouTube already agrees; only the local row had to move
        }
        a.inLibrary = next;
        savingLibrary = true;
        try {
            await api.setAlbumSaved(a.playlistId, next);
            noteLibrary(asItem(), next);
            toast.success(next ? t('library.saved_to_library') : t('toasts.removed_from_library'));
        } catch (e) {
            a.inLibrary = !next;
            toast.error(String(e));
        } finally {
            savingLibrary = false;
        }
    }

    function queue(next: boolean) {
        if (!album?.items.length) return;
        menuOpen = false;
        enqueue(album.items, next, album.title, album.continuation);
    }

    function saveToPlaylist() {
        if (!album?.items.length) return;
        menuOpen = false;
        openAddManyToPlaylist(album.items);
    }

    // A shelf's "See all" opens the same grid route the artist page uses.
    function showMore(s: { title: string; moreBrowseId?: string; moreParams?: string }) {
        const q = new URLSearchParams({ id: s.moreBrowseId!, title: s.title });
        if (s.moreParams) q.set("params", s.moreParams);
        goto(`/list?${q.toString()}`);
    }

    // --- Spotify mode ----------------------------------------------------------------------------
    // The header's colour (read off the cover), which the scrolled bar paints with too, and the big
    // play button's wrapper, which that bar watches to know when to show.
    let spColor = $state<string | null>(null);
    let spPlayEl = $state<HTMLElement | null>(null);
    // The filter as Spotify draws it: a search icon that opens into the box.
    let spSearchOpen = $state(false);
    // The big button pauses and resumes while this album is what the queue plays, as Spotify's
    // does; otherwise it plays the album from the top, the same as Play.
    const spPlaying = $derived(playingFrom(album?.playlistId) && !playback.paused);
    function spPlay() {
        if (playingFrom(album?.playlistId)) api.togglePause().catch((e) => toast.error(String(e)));
        else playAll(null);
    }
    const SP_ICON =
        "relative flex size-8 shrink-0 cursor-pointer items-center justify-center text-[#b3b3b3] transition-[color,transform] duration-100 hover:text-white disabled:cursor-default disabled:opacity-50 disabled:";
    // "Album • 2026": the kind YouTube gives the release (Album, Single, EP) and its year.
    const spKind = $derived(album?.subtitle?.split("\u2022")[0].trim() || t("common.album_singular"));
    const spYear = $derived(album?.items.find((s) => s.year)?.year);
    // Spotify's "18 songs, 1 hr 8 min", from the rows. With a page still to come, or a row with no
    // length, YouTube's own "18 songs • 1 hour, 8 minutes" stands in.
    const spSummary = $derived.by(() => {
        if (!album?.items.length || album.continuation) return album?.secondSubtitle;
        const n = album.items.length;
        const songs = n === 1 ? t("library.songs_count_one") : t("library.songs_count", { count: n });
        const total = totalSeconds(album.items);
        return total === undefined
            ? (album.secondSubtitle ?? songs)
            : t("spotify.playlist.songs_length", { songs, length: lengthText(total) });
    });

    /** The rows' summed length in seconds, or undefined when any row has none to read ("4:05"). */
    function totalSeconds(rows: SongItem[]): number | undefined {
        let total = 0;
        for (const row of rows) {
            const parts = row.duration?.trim() ? row.duration.split(":").map(Number) : [NaN];
            if (parts.some((n) => !Number.isFinite(n))) return undefined;
            total += parts.reduce((s, n) => s * 60 + n, 0);
        }
        return total;
    }

    /** "1 hr 8 min", or "7 min 12 sec" under the hour, as Spotify writes an album's length. */
    function lengthText(total: number): string {
        const h = Math.floor(total / 3600);
        const m = Math.floor((total % 3600) / 60);
        return h
            ? t("spotify.playlist.length_hr_min", { hours: h, minutes: m })
            : t("spotify.playlist.length_min_sec", { minutes: m, seconds: Math.round(total % 60) });
    }
</script>

<!-- The ⋯ menu and the track list, shared by both layouts. -->
{#snippet albumMenu(album: AlbumPage)}
    {#if menuOpen}
        <!-- Moved to <body>: the header clips its overflow, and a menu opened from the
             bottom of it would be cut off. -->
        <button
            class="fixed inset-0 z-40 cursor-default"
            onclick={() => (menuOpen = false)}
            oncontextmenu={(e) => {
                e.preventDefault();
                menuOpen = false;
            }}
            aria-label={t("a11y.close_menu")}
            {@attach toBody}
        ></button>
        <div
            class="fixed z-50 min-w-48 animate-in rounded-lg border bg-popover p-1 text-popover-foreground shadow-xl duration-150 fade-in-0 zoom-in-95"
            style={anchor.style}
            {@attach toBody}
            {@attach fitMenu(anchor)}
        >
            <button
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                onclick={() => queue(true)}
            >
                <HugeiconsIcon
                    icon={ArrowUpNarrowWideIcon}
                    class="h-4 w-4"
                /> {t("player.play_next")}
            </button>
            <button
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                onclick={() => queue(false)}
            >
                <HugeiconsIcon
                    icon={ArrowDownWideNarrowIcon}
                    class="h-4 w-4"
                /> {t("player.add_to_queue")}
            </button>
            <!-- The album's audio playlist is what a radio seeds from; an album page
                 without one (rare) has nothing to ask YouTube for. -->
            {#if !isLocal && album.playlistId}
                <button
                    class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                    onclick={radio}
                >
                    <HugeiconsIcon
                        icon={Radio02Icon}
                        class="h-4 w-4"
                    /> {t("player.start_radio")}
                </button>
            {/if}
            <!-- A local album too: files can go in a playlist on this machine. -->
            <button
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                onclick={saveToPlaylist}
            >
                <HugeiconsIcon
                    icon={PlayListAddIcon}
                    class="h-4 w-4"
                /> {t("player.save_to_playlist")}
            </button>
            <button
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                onclick={() => {
                    menuOpen = false;
                    addPick(asItem());
                }}
            >
                <HugeiconsIcon
                    icon={DashboardSquare02Icon}
                    class="h-4 w-4"
                /> {t("home.add_shortcut")}
            </button>
            {#if !isLocal}
                <button
                    class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent/10"
                    onclick={() => {
                        menuOpen = false;
                        openShare(asItem());
                    }}
                >
                    <HugeiconsIcon
                        icon={Share08Icon}
                        class="h-4 w-4"
                    /> {t("player.share")}
                </button>
            {/if}
        </div>
    {/if}
{/snippet}

{#snippet tracks(album: AlbumPage)}
    <TrackSelectionBar {selection} from={album.title} />
    {#if shown.length}
        <!-- Its width decides which columns fit (`fitColumns`). -->
        <div bind:clientWidth={listPx}>
            <TrackColumns available={availCols} columns={cols} selecting={selection.active} />
            {#each shown as item, i (JSON.stringify([item.video_id, i]))}
                <TrackRow
                    song={item}
                    {selection}
                    selectionKey={selection.visibleKeys[i]}
                    index={i}
                    hideThumb
                    columns={cols}
                    active={item.video_id === nowId}
                    onplay={() => playAll(i)}
                    onAdd={() => openAddManyToPlaylist([item])}
                />
            {/each}
        </div>
    {:else}
        <p class="p-4 text-sm text-muted-foreground">
            {query.trim()
                ? t("library.no_matching_tracks", { query: query.trim() })
                : t("library.empty_album")}
        </p>
    {/if}
{/snippet}

<!-- Spotify mode: the coloured header, an action bar of round icon buttons on its fading tail, the
     same numbered list, then the release line and the shelves around the album as Spotify's. -->
{#snippet spotifyAlbum(album: AlbumPage)}
    <div class="content-in pb-8">
        <SpStickyBar
            title={album.title ?? t("common.album_singular")}
            color={spColor}
            sentinel={spPlayEl}
            playing={spPlaying}
            playLabel={spPlaying ? t("player.pause") : t("player.play")}
            onplay={spPlay}
        />
        <SpEntityHeader
            variant="cover"
            label={spKind}
            title={album.title ?? t("common.album_singular")}
            image={album.thumbnail}
            bind:color={spColor}
        >
            {#snippet meta()}
                {#if album.description}
                    <div class="mb-2 max-w-3xl">
                        <p class="text-sm text-white/70 {expanded ? '' : 'line-clamp-2'}">
                            {album.description}
                        </p>
                        <button
                            class="cursor-pointer text-sm font-bold text-white hover:underline"
                            onclick={() => (expanded = !expanded)}
                        >
                            {expanded ? t("common.less") : t("common.more")}
                        </button>
                    </div>
                {/if}
                <div class="flex flex-wrap items-center gap-1">
                    {#if album.explicit}
                        <ExplicitIcon class="h-4 w-4 shrink-0" />
                    {/if}
                    {#if album.artist}
                        <span class="flex min-w-0 items-center gap-1.5 font-bold text-white">
                            {#if album.artistThumbnail}
                                <img
                                    src={album.artistThumbnail}
                                    alt=""
                                    class="size-6 shrink-0 rounded-full object-cover"
                                />
                            {/if}
                            <ArtistLine runs={album.artistRuns} text={album.artist} />
                        </span>
                    {/if}
                    {#if spYear}
                        {#if album.artist}<span aria-hidden="true">•</span>{/if}
                        <span>{spYear}</span>
                    {/if}
                    {#if spSummary}
                        {#if album.artist || spYear}<span aria-hidden="true">•</span>{/if}
                        <span>{spSummary}</span>
                    {/if}
                </div>
            {/snippet}

            <div class="flex flex-wrap items-center gap-x-6 gap-y-3 p-6">
                <div bind:this={spPlayEl}>
                    <SpPlayButton
                        size="lg"
                        playing={spPlaying}
                        label={spPlaying ? t("player.pause") : t("player.play")}
                        onclick={spPlay}
                    />
                </div>
                <ShuffleMenu
                    dynamic={dynamicOffered}
                    active={shuffleMode}
                    onpick={shuffle}
                    label={t("common.shuffle")}
                    disabled={!album.items.length}
                    class={cn(SP_ICON, shuffleMode && shuffleMode !== "off" && "text-[#1ed760] hover:text-[#3be477]")}
                >
                    <ShuffleMark dynamic={shuffleMode === "dynamic"} class="h-7 w-7" />
                    <!-- Spotify's dot under a toggle that is on. -->
                    {#if shuffleMode && shuffleMode !== "off"}
                        <span class="absolute -bottom-1.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current"></span>
                    {/if}
                </ShuffleMenu>
                <!-- Local albums are already in the Local tab; everything else is savable, signed
                     in or not. -->
                {#if !isLocal}
                    <button
                        class={SP_ICON}
                        aria-label={inLibrary ? t("library.remove_from_library") : t("library.save_to_library")}
                        title={inLibrary ? t("library.remove_from_library") : t("library.save_to_library")}
                        onclick={toggleLibrary}
                        disabled={savingLibrary}
                    >
                        {#if inLibrary}
                            <span class="flex size-7 items-center justify-center rounded-full bg-[#1ed760] text-black">
                                <HugeiconsIcon icon={Tick02Icon} strokeWidth={3} class="h-4 w-4" />
                            </span>
                        {:else}
                            <HugeiconsIcon icon={PlusSignCircleIcon} class="h-7 w-7" />
                        {/if}
                    </button>
                {/if}
                <button
                    class={SP_ICON}
                    onclick={openMenu}
                    aria-label={t("a11y.more_options")}
                    title={t("a11y.more_options")}
                >
                    <HugeiconsIcon icon={MoreHorizontalIcon} class="h-7 w-7" />
                </button>
                <TrackSelectButton
                    {selection}
                    class="relative flex size-8 shrink-0 cursor-pointer items-center justify-center transition-[color,transform] duration-100 hover:text-white"
                />
                <div class="ml-auto flex items-center">
                    {@render spFilter()}
                </div>
            </div>
            <div class="px-6">
                {@render tracks(album)}
            </div>
        </SpEntityHeader>
        {@render albumMenu(album)}

        <!-- The release line under the list, where Spotify puts the date and the label. -->
        {#if spYear || album.secondSubtitle}
            <div class="flex flex-col gap-1 px-6 pt-8 text-[#b3b3b3]">
                {#if spYear}<p class="text-sm">{spYear}</p>{/if}
                {#if album.secondSubtitle}<p class="text-xs">{album.secondSubtitle}</p>{/if}
            </div>
        {/if}

        {#if album.sections?.length}
            <div class="mt-6 flex flex-col gap-6 px-6">
                {#each album.sections as section, i (i + ":" + section.title)}
                    <SpShelf
                        title={section.title}
                        items={section.items}
                        onMore={section.moreBrowseId ? () => showMore(section) : undefined}
                    />
                {/each}
            </div>
        {/if}
    </div>
{/snippet}

<!-- The header's filter as Spotify's search icon, opening into the box on a click and closing
     again when it is left empty. Same `query` as TrackFilter. -->
{#snippet spFilter()}
    <div class="flex h-8 items-center rounded-[4px] {spSearchOpen || query ? 'w-56 bg-white/10' : 'w-8'}">
        <button
            class="flex size-8 shrink-0 cursor-pointer items-center justify-center text-[#b3b3b3] transition-[color,transform] duration-100 hover:text-white"
            aria-label={t("common.search_this_album")}
            title={t("common.search_this_album")}
            onclick={() => (spSearchOpen = true)}
        >
            <HugeiconsIcon icon={Search01Icon} class="h-4 w-4" />
        </button>
        {#if spSearchOpen || query}
            <input
                bind:value={query}
                placeholder={t("common.search_this_album")}
                aria-label={t("common.search_this_album")}
                class="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-[#b3b3b3]"
                {@attach (el) => el.focus()}
                onblur={() => !query && (spSearchOpen = false)}
                onkeydown={(e) => {
                    if (e.key !== "Escape") return;
                    query = "";
                    e.currentTarget.blur();
                }}
            />
            {#if query}
                <button
                    class="flex size-8 shrink-0 cursor-pointer items-center justify-center text-[#b3b3b3] hover:text-white"
                    aria-label={t("a11y.clear_search")}
                    onclick={() => (query = "")}
                >
                    <HugeiconsIcon icon={Cancel01Icon} class="h-4 w-4" />
                </button>
            {/if}
        {/if}
    </div>
{/snippet}

{#if loading}
    <div class="flex h-full items-center justify-center"><LimusicLoader /></div>
{:else if error}
    <div class="p-6"><ErrorState message={error} onRetry={() => load(id)} /></div>
{:else if album}
    {#if spotifyMode.on}
        {@render spotifyAlbum(album)}
    {:else}
    <!-- Header with the blurred album cover as a hero backdrop -->
    <div class="content-in relative overflow-hidden">
        <!-- The wash and its fade share one layer (`art-wash` on the wrapper): see HomeHero. -->
        <div class="art-wash absolute inset-0 overflow-hidden">
            {#if album.thumbnail}
                <!-- Blurred backdrop: blur-2xl destroys any detail a bigger source would carry, so
                     ask for the smallest thing that still reads as the cover's colours. -->
                <img
                    src={thumb(album.thumbnail, 96)}
                    alt=""
                    class="absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-2xl"
                />
            {/if}
            <div
                class="absolute inset-0 bg-gradient-to-t from-background via-background/75 to-background/40"
            ></div>
        </div>

        <div class="absolute right-6 top-6 z-10">
            <TrackFilter bind:value={query} placeholder={t("common.search_this_album")} />
        </div>

        <div class="relative flex flex-col gap-5 p-6 pt-10">
            <div class="flex items-end gap-5">
                <!-- Inline width/height so the size holds even against a stale dev-server CSS that -->
                <!-- hasn't regenerated a newly-used spacing utility (would fall back to intrinsic size). -->
                {#if album.thumbnail}
                    <img
                        src={thumb(album.thumbnail, 400)}
                        alt=""
                        style="width:7rem;height:7rem"
                        class="shrink-0 rounded-xl object-cover shadow-2xl"
                    />
                {:else}
                    <div
                        style="width:7rem;height:7rem"
                        class="shrink-0 rounded-xl bg-muted"
                    ></div>
                {/if}
                <div class="min-w-0">
                    <div
                        class="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                    >
                        {album.subtitle ?? "Album"}
                    </div>
                    <h1
                        class="mt-1 font-heading text-4xl font-bold tracking-tight drop-shadow"
                    >
                        {album.title ?? "Album"}
                    </h1>
                    <div
                        class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground"
                    >
                        {#if album.explicit}
                            <ExplicitIcon class="h-4 w-4 shrink-0" />
                        {/if}
                        {#if album.artist}
                            <span
                                class="flex items-center gap-1.5 font-medium text-foreground"
                            >
                                {#if album.artistThumbnail}
                                    <img
                                        src={album.artistThumbnail}
                                        alt=""
                                        class="h-5 w-5 rounded-full object-cover"
                                    />
                                {/if}
                                <ArtistLine
                                    runs={album.artistRuns}
                                    text={album.artist}
                                />
                            </span>
                        {/if}
                        {#if album.secondSubtitle}
                            <span class="text-muted-foreground/60">•</span>
                            <span>{album.secondSubtitle}</span>
                        {/if}
                    </div>
                </div>
            </div>

            {#if album.description}
                <div class="max-w-2xl">
                    <p
                        class="text-sm text-foreground/80 {expanded
                            ? ''
                            : 'line-clamp-2'}"
                    >
                        {album.description}
                    </p>
                    <button
                        class="mt-1 cursor-pointer text-xs font-semibold uppercase text-muted-foreground hover:text-foreground"
                        onclick={() => (expanded = !expanded)}
                    >
                        {expanded ? t("common.less") : t("common.more")}
                    </button>
                </div>
            {/if}

            <!-- Controls -->
            <div class="relative flex items-center gap-3">
                <button
                    class="flex cursor-pointer items-center gap-2 rounded-full text-foreground bg-primary px-6 py-2.5 text-sm font-semibold transition hover:opacity-90 disabled:opacity-50"
                    onclick={() => playAll(null)}
                    disabled={!album.items.length}
                >
                    <HugeiconsIcon icon={PlayIcon} class="h-4 w-4" /> {t("player.play")}
                </button>
                <!-- Opens the Shuffle / Dynamic shuffle menu where dynamic is on offer; the chevron
                     says so before the click. -->
                <ShuffleMenu
                    dynamic={dynamicOffered}
                    active={shuffleMode}
                    onpick={shuffle}
                    label={t("common.shuffle")}
                    disabled={!album.items.length}
                    class="flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition hover:bg-accent/10 disabled:opacity-50"
                >
                    <ShuffleMark dynamic={shuffleMode === "dynamic"} class="h-4 w-4" />
                    {t("common.shuffle")}
                    {#if dynamicOffered}
                        <HugeiconsIcon icon={ArrowDown01Icon} class="-mr-1 h-3.5 w-3.5 text-muted-foreground" />
                    {/if}
                </ShuffleMenu>
                <!-- Local albums are already in the Local tab; everything else is savable, signed
                     in or not. -->
                {#if !isLocal}
                    <button
                        class="flex cursor-pointer items-center gap-2 rounded-full border px-5 py-2.5 text-sm font-semibold transition hover:bg-accent/10 disabled:opacity-50"
                        class:border-primary={inLibrary}
                        class:text-primary={inLibrary}
                        onclick={toggleLibrary}
                        disabled={savingLibrary}
                    >
                        <!-- altIcon/showAlt, not a ternary: `icon` is read once at mount. -->
                        <HugeiconsIcon
                            icon={BookmarkAdd02Icon}
                            altIcon={BookmarkCheck02Icon}
                            showAlt={inLibrary}
                            class="h-4 w-4"
                        />
                        {inLibrary ? t("library.in_library") : t("library.save_to_library")}
                    </button>
                {/if}
                <TrackSelectButton
                    {selection}
                    class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border transition hover:bg-accent/10 hover:text-foreground"
                />
                <button
                    class="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border text-muted-foreground transition hover:bg-accent/10 hover:text-foreground"
                    onclick={openMenu}
                    aria-label={t("a11y.more_options")}
                >
                    <HugeiconsIcon icon={MoreVerticalIcon} class="h-5 w-5" />
                </button>

                {@render albumMenu(album)}
            </div>
        </div>
    </div>

    <!-- Numbered track list -->
    <div class="content-in p-6 pt-2">
        {@render tracks(album)}
    </div>

    <!-- Other versions of this release, and what sits near it. Ruled off from the tracks so the
         page reads as the album first and its surroundings second. -->
    {#if album.sections?.length}
        <div class="content-in mt-2 flex flex-col gap-8 border-t px-6 pb-8 pt-8">
            {#each album.sections as section, i (i + ":" + section.title)}
                <Shelf
                    title={section.title}
                    items={section.items}
                    onMore={section.moreBrowseId
                        ? () => showMore(section)
                        : undefined}
                />
            {/each}
        </div>
    {/if}
    {/if}
{/if}
