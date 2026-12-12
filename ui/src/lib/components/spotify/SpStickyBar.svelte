<script lang="ts">
	// The bar a Spotify page grows at its top once you scroll past its action bar: the page's colour
	// darkened, its green play button and its title. Put it first in the scrolling container (it is
	// sticky there and takes no room), and point `sentinel` at the big play button: the bar is up
	// while that button is scrolled out of sight under it.
	import SpPlayButton from './SpPlayButton.svelte';

	let {
		title,
		color = null,
		sentinel,
		playing = false,
		busy = false,
		playLabel,
		onplay
	}: {
		title: string;
		color?: string | null;
		sentinel: HTMLElement | null;
		playing?: boolean;
		busy?: boolean;
		playLabel: string;
		onplay: () => void;
	} = $props();

	let up = $state(false);

	/** The nearest ancestor that scrolls: <main> for most pages, the playlist's own list. */
	function scroller(el: HTMLElement): HTMLElement | null {
		for (let p = el.parentElement; p; p = p.parentElement) {
			const o = getComputedStyle(p).overflowY;
			if (o === 'auto' || o === 'scroll') return p;
		}
		return null;
	}

	$effect(() => {
		const el = sentinel;
		if (!el) return;
		const root = scroller(el);
		// The top 64px of the scroller is under this bar, so the button counts as gone once it is
		// behind it.
		const io = new IntersectionObserver(
			([e]) => (up = !e.isIntersecting && e.boundingClientRect.top < (e.rootBounds?.top ?? 0) + 64),
			{ root, rootMargin: '-64px 0px 0px 0px' }
		);
		io.observe(el);
		return () => io.disconnect();
	});
</script>

<div
	class="pointer-events-none sticky top-0 z-30 -mb-16 h-16 transition-opacity duration-200 {up ? 'opacity-100' : 'opacity-0'}"
	aria-hidden={!up}
>
	<div
		class="flex h-full items-center gap-3 rounded-t-lg px-4 {up ? 'pointer-events-auto' : ''}"
		style:background="linear-gradient(rgb(0 0 0 / 0.6), rgb(0 0 0 / 0.6)), {color ?? '#535353'}"
	>
		<SpPlayButton size="md" {playing} {busy} label={playLabel} onclick={onplay} />
		<span class="truncate text-2xl font-bold tracking-[-0.01em] text-white">{title}</span>
	</div>
</div>
