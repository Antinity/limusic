<script lang="ts">
	// Spotify mode's tooltips, for the whole window. The app labels its controls with `title`, which
	// the webview draws as a system tooltip; Spotify's is a small #282828 box that fades in after a
	// beat. While the pointer is on an element with a title, the attribute is set aside (so the
	// system one never shows) and this one is drawn instead, above the element (below it when there
	// is no room). It goes back the moment the pointer leaves, so nothing else sees a difference.
	let tip = $state<{ text: string; x: number; y: number; below: boolean } | null>(null);
	let tipEl = $state<HTMLElement | null>(null);
	let host: HTMLElement | null = null;
	let stash = '';
	let timer: ReturnType<typeof setTimeout> | undefined;

	function restore() {
		if (host && stash && !host.hasAttribute('title')) host.setAttribute('title', stash);
		host = null;
		stash = '';
	}
	function hide() {
		clearTimeout(timer);
		tip = null;
		restore();
	}
	function over(e: PointerEvent) {
		const target = e.target instanceof Element ? e.target : null;
		const el = target?.closest<HTMLElement>('[title]');
		if (!el || el === host) return;
		// A field's title is a hint about what to type, and it sits under the caret: leave it.
		if (el.matches('input, textarea, select, iframe')) return;
		hide();
		const text = el.getAttribute('title')?.trim();
		if (!text) return;
		host = el;
		stash = el.getAttribute('title')!;
		el.removeAttribute('title');
		timer = setTimeout(() => {
			if (host !== el || !el.isConnected) return;
			const r = el.getBoundingClientRect();
			const below = r.top < 56;
			tip = { text, x: r.left + r.width / 2, y: below ? r.bottom + 8 : r.top - 8, below };
		}, 200);
	}
	function out(e: PointerEvent) {
		if (!host) return;
		const to = e.relatedTarget;
		if (to instanceof Node && host.contains(to)) return;
		hide();
	}

	// Scrolling moves the element out from under it. Passive, so it can never hold a scroll up.
	$effect(() => {
		document.addEventListener('wheel', hide, { passive: true, capture: true });
		return () => document.removeEventListener('wheel', hide, { capture: true });
	});

	// Kept inside the window: a button at either edge would otherwise push half its label off it.
	$effect(() => {
		if (!tip || !tipEl) return;
		const r = tipEl.getBoundingClientRect();
		const shift = r.left < 8 ? 8 - r.left : r.right > innerWidth - 8 ? innerWidth - 8 - r.right : 0;
		if (shift) tipEl.style.marginLeft = `${shift}px`;
	});
</script>

<svelte:document
	onpointerover={over}
	onpointerout={out}
	onpointerdown={hide}
	onkeydown={hide}
/>

{#if tip}
	<div
		bind:this={tipEl}
		role="tooltip"
		class="sp-tip pointer-events-none fixed z-[100] whitespace-nowrap rounded-[4px] bg-[#282828] px-2 py-1 text-sm text-white"
		style:left="{tip.x}px"
		style:top="{tip.y}px"
		style:transform="translate(-50%, {tip.below ? '0' : '-100%'})"
	>
		{tip.text}
	</div>
{/if}

<style>
	.sp-tip {
		box-shadow:
			0 16px 24px rgb(0 0 0 / 0.3),
			0 6px 8px rgb(0 0 0 / 0.2);
		animation: sp-tip-in 0.2s ease-in-out;
	}
	@keyframes sp-tip-in {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sp-tip {
			animation: none;
		}
	}
</style>
