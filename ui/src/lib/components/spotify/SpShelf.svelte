<script lang="ts">
	// Spotify's shelf: a heading (with an eyebrow above it, as "Made for …" has), "Show all" on the
	// right, and one row of square cards, as many as fit the width. The rest are a "Show all" away,
	// so the row never wraps or scrolls sideways. Cards are pulled out by their own padding so their
	// covers line up with the heading, as Spotify's do.
	import type { Snippet } from 'svelte';
	import type { BrowseItem } from '$lib/api';
	import SpCard from './SpCard.svelte';
	import { t } from '$lib/i18n.svelte';

	let {
		title,
		eyebrow,
		items = [],
		onMore,
		moreLabel,
		subtitle,
		children
	}: {
		title?: string;
		eyebrow?: string;
		items?: BrowseItem[];
		/** "Show all", and the heading becomes a link to the same place. */
		onMore?: () => void;
		moreLabel?: string;
		/** A subtitle per card instead of the item's own (an artist's discography shows "2024 • Album"). */
		subtitle?: (item: BrowseItem) => string | undefined;
		/** Cards of the caller's own instead of `items`, laid out in the same single row. */
		children?: Snippet;
	} = $props();

	// Only the cards one row holds are rendered. The rest would be laid out and kept in memory on
	// every shelf of a long home for nothing: "Show all" is the way to them. Six until measured.
	let rowWidth = $state(0);
	const CARD_MIN = 168; // 10.5rem, the grid's minimum column
	const fits = $derived(rowWidth ? Math.max(1, Math.floor(rowWidth / CARD_MIN)) : 6);
	const shown = $derived(items.slice(0, fits));
</script>

<section class="flex flex-col gap-2">
	{#if title}
		<div class="flex items-end justify-between gap-4">
			<div class="min-w-0">
				{#if eyebrow}<p class="text-sm text-[#b3b3b3]">{eyebrow}</p>{/if}
				<h2 class="truncate text-2xl font-bold tracking-[-0.01em] text-white">
					{#if onMore}
						<button class="cursor-pointer hover:underline" onclick={onMore}>{title}</button>
					{:else}
						{title}
					{/if}
				</h2>
			</div>
			{#if onMore}
				<button
					class="shrink-0 cursor-pointer pb-1 text-sm font-bold text-[#b3b3b3] hover:underline"
					onclick={onMore}
				>
					{moreLabel ?? t('spotify.show_all')}
				</button>
			{/if}
		</div>
	{/if}
	<div class="sp-row -mx-3" bind:clientWidth={rowWidth}>
		{#if children}
			{@render children()}
		{:else}
			{#each shown as item (item.kind + item.id)}
				<SpCard {item} subtitle={subtitle?.(item)} />
			{/each}
		{/if}
	</div>
</section>

<style>
	/* One row: as many columns as fit at Spotify's card width, and every row after the first is
	   zero high and clipped, so overflowing cards simply aren't shown. */
	.sp-row {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr));
		grid-template-rows: auto;
		grid-auto-rows: 0;
		overflow: hidden;
	}
</style>
