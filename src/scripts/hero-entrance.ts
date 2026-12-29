import type { gsap } from "gsap";

/** Optional enhancement: the server-rendered hero is always readable without it. */
export function mountHeroEntrance(hero: HTMLElement | null): () => void {
	if (!hero) return () => {};

	const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
	if (!motion.matches) return () => {};

	let disposed = false;
	let context: ReturnType<typeof gsap.context> | undefined;
	const startedAt = performance.now();

	const cleanup = () => {
		disposed = true;
		context?.revert();
		context = undefined;
		motion.removeEventListener("change", onMotionChange);
		hero.removeEventListener("focusin", cleanup);
	};
	const onMotionChange = () => {
		if (!motion.matches) cleanup();
	};

	motion.addEventListener("change", onMotionChange);
	// Never animate a navigation control away from keyboard focus.
	hero.addEventListener("focusin", cleanup);

	void import("gsap")
		.then(({ gsap }) => {
			// Don't replay the entrance after navigation, scrolling, or a slow download.
			if (
				disposed ||
				!hero.isConnected ||
				document.hidden ||
				window.scrollY > 0 ||
				performance.now() - startedAt > 1000
			) {
				cleanup();
				return;
			}

			context = gsap.context(() => {
				gsap.fromTo(
					hero.querySelectorAll(
						".home-hero-name, .home-hero-tagline, .home-hero-cta",
					),
					// 95% keeps even the muted nav above 4.5:1 on the home paper.
					{ opacity: 0.95, y: 6 },
					{
						opacity: 1,
						y: 0,
						duration: 0.38,
						stagger: 0.06,
						ease: "power2.out",
						clearProps: "opacity,transform",
					},
				);
			}, hero);
		})
		.catch(cleanup);

	return cleanup;
}
