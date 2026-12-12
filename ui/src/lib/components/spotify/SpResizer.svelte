<script lang="ts">
	// Spotify's panel resizer: an invisible strip as wide as the gutter on a panel's edge, that shows
	// a 1px line on hover and turns it white while dragged. A visually hidden range input inside does
	// the same job from the keyboard, as Spotify's does. Put it in a `relative` box that is not
	// clipped: it sits in the gutter, outside the panel.
	let {
		edge,
		value,
		min,
		max,
		label,
		onresize
	}: {
		/** 'end': the panel's right edge (Your Library). 'start': its left (the right panel). */
		edge: 'start' | 'end';
		value: number;
		min: number;
		max: number;
		label: string;
		/** Every move, and once more with `commit` when the drag (or key press) is over. */
		onresize: (width: number, commit: boolean) => void;
	} = $props();

	let dragging = $state(false);
	let startX = 0;
	let startW = 0;
	let last = 0;
	// Pointer events come faster than frames, and every width is a layout of the whole window: one
	// per frame, the latest.
	let frame = 0;

	function down(e: PointerEvent) {
		if (e.button !== 0) return;
		e.preventDefault();
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
		startX = e.clientX;
		startW = last = value;
		dragging = true;
	}
	function move(e: PointerEvent) {
		if (!dragging) return;
		const dx = e.clientX - startX;
		last = startW + (edge === 'end' ? dx : -dx);
		if (!frame)
			frame = requestAnimationFrame(() => {
				frame = 0;
				if (dragging) onresize(last, false);
			});
	}
	function up() {
		if (!dragging) return;
		dragging = false;
		cancelAnimationFrame(frame);
		frame = 0;
		onresize(last, true);
	}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="sp-resizer {edge}"
	class:dragging
	onpointerdown={down}
	onpointermove={move}
	onpointerup={up}
	onpointercancel={up}
	ondblclick={() => onresize(value <= min ? max : min, true)}
>
	<input
		type="range"
		class="sr-only"
		{min}
		{max}
		step="10"
		{value}
		aria-label={label}
		oninput={(e) => onresize(Number(e.currentTarget.value), false)}
		onchange={(e) => onresize(Number(e.currentTarget.value), true)}
	/>
</div>
{#if dragging}
	<!-- Keeps the cursor and stops the page under it from taking hovers and selections mid-drag. -->
	<div class="fixed inset-0 z-[60] cursor-col-resize"></div>
{/if}

<style>
	.sp-resizer {
		position: absolute;
		top: 0;
		bottom: 0;
		z-index: 5;
		display: flex;
		width: var(--spotify-gutter, 8px);
		align-items: center;
		justify-content: center;
		cursor: col-resize;
		opacity: 0;
		touch-action: none;
		transition: opacity 0.15s ease-out;
	}
	.end {
		right: calc(-1 * var(--spotify-gutter, 8px));
	}
	.start {
		left: calc(-1 * var(--spotify-gutter, 8px));
	}
	.sp-resizer:hover,
	.sp-resizer:focus-within,
	.dragging {
		opacity: 1;
	}
	.sp-resizer::after {
		content: '';
		width: 1px;
		height: calc(100% - 16px);
		border-radius: 1px;
		background-color: #7c7c7c;
		transition: background-color 0.15s ease-out;
	}
	.dragging::after {
		background-color: #ffffff;
	}
	.sp-resizer:focus-within {
		outline: 2px solid #3673d4;
		outline-offset: -2px;
	}
</style>
