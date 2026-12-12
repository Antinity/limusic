// Spotify mode: the Spotify theme (theme.svelte.ts) swaps more than colours. With it on, the shell
// is Spotify's (a Your Library panel on the left, the page, a right-hand panel for what is playing)
// and the main pages take Spotify's layouts. This module owns the state that only that shell has;
// everything it shows comes from the same stores and actions as the regular layout.
//
// It imports nothing from player.svelte.ts so that the player store can read it (openPlayer asks
// whether the mode is on) without a cycle.

import { MediaQuery } from 'svelte/reactivity';
import { theme } from './theme.svelte';
import { hexToHsv, hsvToHex, isLight } from './color';
import { artworkAccent } from './artcolor';
import { setWebPref } from './webprefs';

/** What the right-hand panel shows: the playing track, the queue, its lyrics, the comments, or
 *  nothing. */
export type SpPanel = 'np' | 'queue' | 'lyrics' | 'comments' | null;
/** Where the lyrics are open outside the right panel: over the page, or the whole screen. */
export type LyricsView = false | 'page' | 'full';
/** What the lyrics sit on: the cover's colour as a gradient or one deep shade, or a colour of
 *  the user's own. */
export type LyricsBg = 'gradient' | 'solid' | 'custom';
const LYRICS_BGS: LyricsBg[] = ['gradient', 'solid', 'custom'];
const HEX = /^#[0-9a-f]{6}$/i;
/** Your Library's filter chips. */
export type LibFilter = 'playlist' | 'album' | 'artist' | 'local' | null;
/** Your Library's sort menu. "Recently added" is the order the library itself arrives in. */
export type LibSort = 'recents' | 'added' | 'alpha' | 'creator';
export type LibView = 'compact' | 'list' | 'grid';

/** Your Library's width, as Spotify's: 72px collapsed to a column of covers, else 280–420. A drag
 *  that ends between the two snaps to whichever it is nearer. */
export const LIB_COLLAPSED = 72;
export const LIB_MIN = 280;
export const LIB_MAX = 420;
/** The right panel's, which never collapses (its buttons close it instead). */
export const PANEL_MIN = 280;
export const PANEL_MAX = 420;

const SORTS: LibSort[] = ['recents', 'added', 'alpha', 'creator'];
const VIEWS: LibView[] = ['compact', 'list', 'grid'];
const KEY = 'spotify-ui';

/** True while the Spotify theme is on, which is what turns the mode on. Reactive. */
export const spotifyMode = {
	get on() {
		return theme.id === 'spotify';
	}
};

export const sp = $state({
	panel: 'np' as SpPanel,
	/** Lyrics over the page, as Spotify shows them, or full screen. The right panel can hold them
	 *  too (`panel: 'lyrics'`). */
	lyrics: false as LyricsView,
	lyricsBg: 'gradient' as LyricsBg,
	lyricsColor: '#3d2b8c',
	filter: null as LibFilter,
	sort: 'recents' as LibSort,
	view: 'list' as LibView,
	/** Your Library's own search box, not persisted. */
	query: '',
	libWidth: LIB_MIN,
	/** Your Library spread over the page area (its expand button), as Spotify's. Not kept across
	 *  launches: Spotify opens on the normal sidebar too. */
	libExpanded: false,
	/** The expanded library keeps a view of its own, as Spotify's does: a grid unless changed. */
	wideView: 'grid' as LibView,
	/** The open width to go back to when it is uncollapsed. */
	libOpenWidth: LIB_MIN,
	panelWidth: PANEL_MIN
});

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

try {
	const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
	if (['np', 'queue', 'lyrics', 'comments', null].includes(saved?.panel)) sp.panel = saved.panel;
	if (LYRICS_BGS.includes(saved?.lyricsBg)) sp.lyricsBg = saved.lyricsBg;
	if (typeof saved?.lyricsColor === 'string' && HEX.test(saved.lyricsColor)) sp.lyricsColor = saved.lyricsColor;
	if (SORTS.includes(saved?.sort)) sp.sort = saved.sort;
	if (VIEWS.includes(saved?.view)) sp.view = saved.view;
	if (VIEWS.includes(saved?.wideView)) sp.wideView = saved.wideView;
	const lib = num(saved?.libWidth);
	if (lib !== null) sp.libWidth = lib <= LIB_COLLAPSED ? LIB_COLLAPSED : clamp(lib, LIB_MIN, LIB_MAX);
	const open = num(saved?.libOpenWidth);
	if (open !== null) sp.libOpenWidth = clamp(open, LIB_MIN, LIB_MAX);
	const panel = num(saved?.panelWidth);
	if (panel !== null) sp.panelWidth = clamp(panel, PANEL_MIN, PANEL_MAX);
} catch {
	// unparseable: keep the defaults
}

function persist() {
	setWebPref(
		KEY,
		JSON.stringify({
			panel: sp.panel,
			lyricsBg: sp.lyricsBg,
			lyricsColor: sp.lyricsColor,
			sort: sp.sort,
			view: sp.view,
			wideView: sp.wideView,
			libWidth: sp.libWidth,
			libOpenWidth: sp.libOpenWidth,
			panelWidth: sp.panelWidth
		})
	);
}

/** The player bar's panel buttons: the same button closes what it opened. */
export function togglePanel(panel: Exclude<SpPanel, null>) {
	sp.panel = sp.panel === panel ? null : panel;
	persist();
}

export function setPanel(panel: SpPanel) {
	sp.panel = panel;
	persist();
}

export function setLibrary(patch: Partial<Pick<typeof sp, 'sort' | 'view' | 'wideView'>>) {
	Object.assign(sp, patch);
	persist();
}

export const libCollapsed = () => sp.libWidth <= LIB_COLLAPSED;

// Below lg the window has no room for an open library: covers only, whatever its width says.
const lg = new MediaQuery('(min-width: 64rem)');
/** Your Library as it is on screen: what the layout gives it, and what the views over the page
 *  measure their left edge from. */
export const libShown = {
	get open() {
		return lg.current && !libCollapsed();
	},
	get width() {
		return this.open ? sp.libWidth : LIB_COLLAPSED;
	}
};

/** A drag or a keyboard step on Your Library's edge. It snaps as it goes, like Spotify's: past the
 *  midpoint between collapsed and the narrowest open width it is one or the other, never between.
 *  `commit` once the drag ends, which is when it is saved. */
export function resizeLibrary(width: number, commit: boolean) {
	sp.libWidth = width < (LIB_COLLAPSED + LIB_MIN) / 2 ? LIB_COLLAPSED : clamp(width, LIB_MIN, LIB_MAX);
	if (!libCollapsed()) sp.libOpenWidth = sp.libWidth;
	if (commit) persist();
}

/** The collapse button, and the library icon that undoes it, back to the width it had open. */
export function toggleLibrary() {
	sp.libWidth = libCollapsed() ? sp.libOpenWidth : LIB_COLLAPSED;
	persist();
}

export function resizePanel(width: number, commit: boolean) {
	sp.panelWidth = clamp(width, PANEL_MIN, PANEL_MAX);
	if (commit) persist();
}

export function setLyricsBg(patch: Partial<Pick<typeof sp, 'lyricsBg' | 'lyricsColor'>>) {
	Object.assign(sp, patch);
	persist();
}

/** The playing cover's colour, for a component to paint with. Call during component setup. */
export function artTint(thumbUrl: () => string | undefined): { current: string | null } {
	const tint = $state({ current: null as string | null });
	$effect(() => {
		const url = thumbUrl();
		if (!url) return void (tint.current = null);
		let live = true;
		artworkAccent(url).then((hex) => live && (tint.current = hex));
		return () => (live = false);
	});
	return tint;
}

/**
 * What lyrics are drawn on, and in. Auto keeps the cover's hue but holds it dark enough that white
 * reads on it, however pale the cover: solid at one deep shade, gradient running from a mid shade
 * to a deep one. A grey cover stays grey. A custom colour gets whichever of black or white text
 * reads on it.
 */
export function lyricsPaint(art: string | null): { background: string; text: string; dim: string } {
	if (sp.lyricsBg === 'custom') {
		const light = isLight(sp.lyricsColor);
		return {
			background: sp.lyricsColor,
			text: light ? '#000000' : '#ffffff',
			dim: light ? 'rgb(0 0 0 / 0.5)' : 'rgb(255 255 255 / 0.55)'
		};
	}
	const hsv = (art ? hexToHsv(art) : null) ?? { h: 0, s: 0, v: 0.3 };
	const s = hsv.s < 0.08 ? 0 : Math.min(0.8, Math.max(hsv.s, 0.35));
	const shade = (v: number) => hsvToHex({ h: hsv.h, s, v });
	const background =
		sp.lyricsBg === 'solid'
			? shade(Math.min(hsv.v, 0.42))
			: `linear-gradient(160deg, ${shade(Math.min(Math.max(hsv.v, 0.38), 0.55))} 0%, ${shade(0.14)} 100%)`;
	return { background, text: '#ffffff', dim: 'rgb(255 255 255 / 0.55)' };
}
