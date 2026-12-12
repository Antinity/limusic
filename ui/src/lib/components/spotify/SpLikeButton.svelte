<script lang="ts">
	// Spotify's save button: a + in a ring, and once saved a solid green disc with a black check.
	// Saving pops it (1 → 1.1 → 1) the way Spotify's does. In Limusic saving is the Like rating, which
	// puts the song in Liked Music.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PlusSignCircleIcon, Tick02Icon } from '@hugeicons/core-free-icons';
	import { t } from '$lib/i18n.svelte';

	let {
		liked,
		onclick,
		size = 'sm',
		class: className = ''
	}: {
		liked: boolean;
		onclick: () => void;
		/** 16px in rows and the player bar, 24px in the right panel. */
		size?: 'sm' | 'md';
		class?: string;
	} = $props();

	let popping = $state(false);
	const box = $derived(size === 'md' ? 'size-6' : 'size-4');
</script>

<button
	class="flex shrink-0 cursor-pointer items-center justify-center rounded-full p-1 transition-[transform,color] duration-150 ease-[cubic-bezier(0.3,0,0,1)] {liked
		? 'text-[#1ed760]'
		: 'text-[#b3b3b3] hover:text-white'} {className}"
	aria-label={liked ? t('player.remove_from_liked') : t('player.save_to_liked')}
	aria-pressed={liked}
	title={liked ? t('player.remove_from_liked') : t('player.save_to_liked')}
	onclick={(e) => {
		e.stopPropagation();
		if (!liked) popping = true;
		onclick();
	}}
>
	<span class="inline-flex {box}" class:sp-pop={popping} onanimationend={() => (popping = false)}>
		{#if liked}
			<span class="flex h-full w-full items-center justify-center rounded-full bg-[#1ed760] text-black">
				<HugeiconsIcon icon={Tick02Icon} strokeWidth={3} class="h-[70%] w-[70%]" />
			</span>
		{:else}
			<HugeiconsIcon icon={PlusSignCircleIcon} strokeWidth={1.8} class="h-full w-full" />
		{/if}
	</span>
</button>

<style>
	.sp-pop {
		animation: sp-pop 0.35s cubic-bezier(0.3, 0, 0, 1);
	}
	@keyframes sp-pop {
		35% {
			transform: scale(1.1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sp-pop {
			animation: none;
		}
	}
</style>
