import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mountHeroEntrance } from "@/scripts/hero-entrance";

const { context, fromTo, revert } = vi.hoisted(() => ({
	context: vi.fn(),
	fromTo: vi.fn(),
	revert: vi.fn(),
}));
vi.mock("gsap", () => ({ gsap: { context, fromTo } }));

describe("hero entrance", () => {
	let hero: HTMLElement;
	let motion: MediaQueryList;
	let onChange: EventListener;

	beforeEach(() => {
		vi.clearAllMocks();
		document.body.innerHTML = `<section id="hero"><h1 class="home-hero-name">Name</h1><p class="home-hero-tagline">Intro</p><nav class="home-hero-cta"><a href="/works/">Works</a></nav></section>`;
		hero = document.querySelector<HTMLElement>("#hero")!;
		motion = {
			matches: true,
			addEventListener: vi.fn((_type, callback) => {
				onChange = callback as EventListener;
			}),
			removeEventListener: vi.fn(),
		} as unknown as MediaQueryList;
		vi.stubGlobal(
			"matchMedia",
			vi.fn(() => motion),
		);
		context.mockImplementation((callback: () => void) => {
			callback();
			return { revert };
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		document.body.innerHTML = "";
	});

	it("animates only the three hero groups for a total of half a second", async () => {
		const cleanup = mountHeroEntrance(hero);
		await vi.waitFor(() => expect(fromTo).toHaveBeenCalledOnce());
		const [targets, from, to] = fromTo.mock.calls[0];
		expect(Array.from(targets)).toHaveLength(3);
		expect(from).toEqual({ opacity: 0.95, y: 6 });
		expect(to).toMatchObject({
			opacity: 1,
			y: 0,
			duration: 0.38,
			stagger: 0.06,
			clearProps: "opacity,transform",
		});
		expect(to.duration + to.stagger * 2).toBe(0.5);
		cleanup();
		expect(revert).toHaveBeenCalledOnce();
	});

	it("leaves reduced-motion content untouched", async () => {
		Object.assign(motion, { matches: false });
		mountHeroEntrance(hero)();
		await Promise.resolve();
		expect(context).not.toHaveBeenCalled();
		expect(motion.addEventListener).not.toHaveBeenCalled();
		expect(hero.querySelector("h1")?.getAttribute("style")).toBeNull();
	});

	it("does nothing on pages without a hero", () => {
		mountHeroEntrance(null)();
		expect(window.matchMedia).not.toHaveBeenCalled();
	});

	it("does not animate if disposed while GSAP is loading", async () => {
		mountHeroEntrance(hero)();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(context).not.toHaveBeenCalled();
	});

	it("restores the static view when reduced motion is enabled", async () => {
		const cleanup = mountHeroEntrance(hero);
		await vi.waitFor(() => expect(context).toHaveBeenCalledOnce());
		Object.assign(motion, { matches: false });
		onChange(new Event("change"));
		expect(revert).toHaveBeenCalledOnce();
		expect(motion.removeEventListener).toHaveBeenCalledWith("change", onChange);
		cleanup();
	});

	it("restores the static view on keyboard focus", async () => {
		const cleanup = mountHeroEntrance(hero);
		await vi.waitFor(() => expect(context).toHaveBeenCalledOnce());
		hero
			.querySelector("a")!
			.dispatchEvent(new Event("focusin", { bubbles: true }));
		expect(revert).toHaveBeenCalledOnce();
		cleanup();
	});

	it("skips an entrance when the visitor has already scrolled", async () => {
		vi.stubGlobal("scrollY", 100);
		const cleanup = mountHeroEntrance(hero);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(context).not.toHaveBeenCalled();
		cleanup();
	});

	it("skips a late entrance after a slow download", async () => {
		vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValue(1500);
		const cleanup = mountHeroEntrance(hero);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(context).not.toHaveBeenCalled();
		cleanup();
	});

	it("does not animate a detached hero", async () => {
		const cleanup = mountHeroEntrance(hero);
		hero.remove();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(context).not.toHaveBeenCalled();
		cleanup();
	});

	it("fails open if the animation cannot start", async () => {
		context.mockImplementationOnce(() => {
			throw new Error("animation unavailable");
		});
		mountHeroEntrance(hero);
		await vi.waitFor(() =>
			expect(motion.removeEventListener).toHaveBeenCalled(),
		);
		expect(hero.querySelector("h1")?.getAttribute("style")).toBeNull();
	});
});
