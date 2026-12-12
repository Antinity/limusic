<script lang="ts">
	// Spotify's green play button: 32px in lists and the shortcut grid, 48px on cards and the
	// scrolled bar, 56px in a page's action bar. Pause while its source is the one playing.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlayIcon, PauseIcon } from '@hugeicons/core-free-icons';
	import LimusicLoader from '../LimusicLoader.svelte';

	let {
		size = 'md',
		playing = false,
		busy = false,
		label,
		onclick,
		class: className = ''
	}: {
		size?: 'sm' | 'md' | 'lg';
		playing?: boolean;
		busy?: boolean;
		label: string;
		onclick: (e: MouseEvent) => void;
		class?: string;
	} = $props();

	const box = $derived({ sm: 'size-8', md: 'size-12', lg: 'size-14' }[size]);
	const icon = $derived({ sm: 'h-4 w-4', md: 'h-5 w-5', lg: 'h-6 w-6' }[size]);
</script>

<button
	data-sp-play
	class="flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#1ed760] text-black transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.3,0,0,1)] hover:bg-[#3be477] active:bg-[#1aa34a] disabled:cursor-default {box} {className}"
	aria-label={label}
	title={label}
	disabled={busy}
	onclick={(e) => {
		e.stopPropagation();
		onclick(e);
	}}
>
	{#if busy}
		<LimusicLoader class="{icon} text-black" />
	{:else}
		<!-- altIcon/showAlt, not a ternary: HugeiconsIcon reads `icon` once at mount. -->
		<HugeiconsIcon icon={PlayIcon} altIcon={PauseIcon} showAlt={playing} class="{icon} fill-current" />
	{/if}
</button>
