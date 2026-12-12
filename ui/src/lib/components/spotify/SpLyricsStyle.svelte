<script lang="ts">
	// What the lyrics sit on (spotify.svelte.ts, `lyricsPaint`): the cover's colour as a gradient or
	// one deep shade, or a colour of your own. One button wherever lyrics are open, so the choice is
	// made where its effect shows.
	import { HugeiconsIcon } from '@hugeicons/svelte';
	import { PaintBoardIcon, Tick02Icon } from '@hugeicons/core-free-icons';
	import * as Popover from '$lib/components/ui/popover';
	import ColorPicker from '../ColorPicker.svelte';
	import { setLyricsBg, sp, type LyricsBg } from '$lib/spotify.svelte';
	import { t } from '$lib/i18n.svelte';

	let { class: className = '' }: { class?: string } = $props();
	let open = $state(false);

	const OPTIONS: { id: LyricsBg; label: () => string; hint: () => string }[] = [
		{ id: 'gradient', label: () => t('spotify.lyrics_bg_gradient'), hint: () => t('spotify.lyrics_bg_gradient_hint') },
		{ id: 'solid', label: () => t('spotify.lyrics_bg_solid'), hint: () => t('spotify.lyrics_bg_solid_hint') },
		{ id: 'custom', label: () => t('spotify.lyrics_bg_custom'), hint: () => t('spotify.lyrics_bg_custom_hint') }
	];
</script>

<Popover.Root bind:open>
	<Popover.Trigger
		class="flex size-8 cursor-pointer items-center justify-center rounded-full bg-black/30 text-white transition-colors duration-150 hover:bg-black/50 {className}"
		aria-label={t('spotify.lyrics_style')}
		title={t('spotify.lyrics_style')}
	>
		<HugeiconsIcon icon={PaintBoardIcon} class="h-4 w-4" />
	</Popover.Trigger>
	<Popover.Content side="bottom" align="end" class="w-72 gap-0 p-1">
		<p class="px-3 pb-1 pt-2 text-[11px] font-bold text-[#b3b3b3]">{t('spotify.lyrics_style')}</p>
		{#each OPTIONS as opt (opt.id)}
			<button
				class="flex w-full cursor-pointer items-start justify-between gap-3 rounded-[2px] px-3 py-2 text-left hover:bg-white/10"
				aria-pressed={sp.lyricsBg === opt.id}
				onclick={() => setLyricsBg({ lyricsBg: opt.id })}
			>
				<span class="min-w-0">
					<span class="block text-sm {sp.lyricsBg === opt.id ? 'text-[#1ed760]' : 'text-white/90'}">{opt.label()}</span>
					<span class="block text-xs text-[#b3b3b3]">{opt.hint()}</span>
				</span>
				{#if sp.lyricsBg === opt.id}<HugeiconsIcon icon={Tick02Icon} class="mt-0.5 h-4 w-4 shrink-0 text-[#1ed760]" />{/if}
			</button>
		{/each}
		{#if sp.lyricsBg === 'custom'}
			<div class="px-3 pb-3 pt-2">
				<ColorPicker
					value={sp.lyricsColor}
					oninput={(hex) => (sp.lyricsColor = hex)}
					onchange={(hex) => setLyricsBg({ lyricsColor: hex })}
				/>
			</div>
		{/if}
	</Popover.Content>
</Popover.Root>
