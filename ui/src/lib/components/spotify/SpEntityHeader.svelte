<script lang="ts">
	// The head of a Spotify playlist, album or artist page. The page takes its colour from the cover:
	// the header is that colour, and it carries on, fading out, behind whatever comes next (the
	// action bar and the top of the list, the `children`).
	//
	// 'cover': the cover beside the title, a "Playlist" / "Album" label above it, the meta row under.
	// 'banner': an artist's wide image across the whole header, the name over its bottom edge.
	//
	// The title is set as large as Spotify sets it and steps down for longer titles; the container
	// query keeps it inside the header at any width.
	import type { Snippet } from 'svelte';
	import LogoMark from '../LogoMark.svelte';
	import { artworkAccent } from '$lib/artcolor';
	import { thumb } from '$lib/thumb';

	let {
		variant = 'cover',
		label,
		title,
		image,
		round = false,
		color = $bindable(null),
		meta,
		above,
		children
	}: {
		variant?: 'cover' | 'banner';
		label?: string;
		title: string;
		image?: string | null;
		/** A round cover (an artist's avatar, in 'cover'). */
		round?: boolean;
		/** The colour the page took from the cover, for a caller that paints with it too (the
		 *  scrolled bar). Null until the cover is read. */
		color?: string | null;
		/** The row under the title: owner, year, count, length. */
		meta?: Snippet;
		/** Above the title in 'banner' (the "Verified" line). */
		above?: Snippet;
		children?: Snippet;
	} = $props();

	$effect(() => {
		const url = thumb(image ?? undefined, 120);
		if (!url) return void (color = null);
		let live = true;
		artworkAccent(url).then((hex) => live && (color = hex));
		return () => (live = false);
	});
	const base = $derived(color ?? '#535353');

	// 96px for a short title, then down in Spotify's steps as it gets longer.
	const size = $derived(
		title.length <= 14 ? 6 : title.length <= 24 ? 4.5 : title.length <= 40 ? 3 : 2
	);
	let failed = $state(false);
</script>

<div class="sp-entity" style:--sp-color={base}>
	{#if variant === 'banner'}
		<header class="relative flex h-[clamp(20rem,40vh,25rem)] items-end overflow-hidden bg-[var(--sp-color)]">
			{#if image && !failed}
				<img
					src={thumb(image, 1200)}
					alt=""
					class="absolute inset-0 h-full w-full object-cover object-[50%_25%]"
					onerror={() => (failed = true)}
				/>
			{/if}
			<div class="absolute inset-0 bg-[linear-gradient(transparent_0%,rgb(0_0_0/0.5)_100%)]"></div>
			<div class="relative flex w-full flex-col gap-2 px-6 pb-6">
				{#if above}{@render above()}{/if}
				<h1
					class="sp-title font-black text-white [text-shadow:0_4px_32px_rgb(0_0_0/0.3)]"
					style:--sp-size="{size}rem"
				>
					{title}
				</h1>
				{#if meta}<div class="text-base text-white">{@render meta()}</div>{/if}
			</div>
		</header>
	{:else}
		<!-- A gradient over a colour is the `background` shorthand's, not a background-image a
		     utility class can carry, hence the inline style. -->
		<header
			class="flex min-h-[21rem] items-end gap-6 px-6 pb-6 pt-16 transition-[background-color] duration-500"
			style:background="linear-gradient(transparent 0%, rgb(0 0 0 / 0.5) 100%), var(--sp-color)"
		>
			<div
				class="relative size-[clamp(8rem,18vw,14.5rem)] shrink-0 overflow-hidden bg-[#282828] shadow-[0_4px_60px_rgb(0_0_0/0.5)] {round
					? 'rounded-full'
					: 'rounded-[4px]'}"
			>
				{#if image && !failed}
					<img src={thumb(image, 600)} alt="" class="h-full w-full object-cover" onerror={() => (failed = true)} />
				{:else}
					<LogoMark class="absolute inset-0 m-auto size-1/2 text-white/20" />
				{/if}
			</div>
			<div class="flex min-w-0 flex-1 flex-col gap-2 text-white">
				{#if label}<p class="text-sm">{label}</p>{/if}
				<h1 class="sp-title font-extrabold" style:--sp-size="{size}rem">{title}</h1>
				{#if meta}<div class="text-sm text-white/70">{@render meta()}</div>{/if}
			</div>
		</header>
	{/if}
	<div class="relative">
		<div
			class="pointer-events-none absolute inset-x-0 top-0 h-[14.5rem] bg-[linear-gradient(color-mix(in_srgb,var(--sp-color)_60%,black)_0%,transparent_100%)] opacity-70"
		></div>
		<div class="relative">{@render children?.()}</div>
	</div>
</div>

<style>
	/* The header alone is the size container its title is fitted to. Around the track list too,
	   it would put a windowed list inside size containment, which costs WebKitGTK its scroll
	   position (trackcolumns.ts) and every row a containment check. */
	.sp-entity > header {
		container-type: inline-size;
	}
	.sp-title {
		/* Spotify's size, but never wider than the header leaves it room for. */
		font-size: min(var(--sp-size), 9cqi);
		line-height: 1;
		letter-spacing: -0.04em;
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 3;
		line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
		padding-block: 0.08em;
	}
</style>
