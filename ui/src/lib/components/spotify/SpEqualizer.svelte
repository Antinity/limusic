<script lang="ts">
	// Spotify's playing mark: four green bars that bounce while the track plays and stand still when
	// it is paused. Transform-only, so the bounce is the compositor's. It does loop, which the regular
	// layout avoids on purpose (TrackRow's still speaker, docs/UI-PERFORMANCE.md): Spotify mode takes
	// that cost for the one playing row, only while it plays, and not for anyone who asked for less
	// motion.
	let { playing, class: className = '' }: { playing: boolean; class?: string } = $props();
</script>

<span class="sp-eq {className}" class:playing aria-hidden="true">
	<span></span><span></span><span></span><span></span>
</span>

<style>
	.sp-eq {
		display: inline-flex;
		height: 0.875rem;
		width: 0.875rem;
		align-items: flex-end;
		justify-content: space-between;
	}
	.sp-eq > span {
		width: 2px;
		height: 100%;
		border-radius: 1px;
		background: #1ed760;
		transform-origin: bottom;
		transform: scaleY(0.35);
	}
	.sp-eq > span:nth-child(2) {
		transform: scaleY(0.75);
	}
	.sp-eq > span:nth-child(3) {
		transform: scaleY(0.5);
	}
	.sp-eq > span:nth-child(4) {
		transform: scaleY(0.9);
	}
	@media (prefers-reduced-motion: no-preference) {
		.playing > span {
			animation: sp-eq 0.9s ease-in-out infinite alternate;
		}
		.playing > span:nth-child(2) {
			animation-duration: 0.7s;
			animation-delay: -0.3s;
		}
		.playing > span:nth-child(3) {
			animation-duration: 1.1s;
			animation-delay: -0.6s;
		}
		.playing > span:nth-child(4) {
			animation-duration: 0.8s;
			animation-delay: -0.15s;
		}
	}
	@keyframes sp-eq {
		from {
			transform: scaleY(0.2);
		}
		to {
			transform: scaleY(1);
		}
	}
</style>
