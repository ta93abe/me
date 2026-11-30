import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it, vi } from "vitest";

import {
	POSTHOG_IDLE_TIMEOUT_MS,
	POSTHOG_INIT_OPTIONS,
	bootPostHog,
	createCaptureQueue,
	createDeferredSessionRecording,
	scheduleAfterLoadThenIdle,
	scheduleWhenIdleOrInteractive,
	type LoadSchedulerHost,
	type PostHogClient,
	type PostHogInitConfig,
} from "@/scripts/posthog-boot";

function createHost(overrides: Partial<LoadSchedulerHost> = {}): {
	host: LoadSchedulerHost;
	listeners: Map<string, Set<() => void>>;
} {
	const listeners = new Map<string, Set<() => void>>();

	const host: LoadSchedulerHost = {
		setTimeout: vi.fn((callback: () => void, _ms: number) => {
			callback();
			return 1;
		}),
		clearTimeout: vi.fn(),
		addEventListener: vi.fn((type: string, listener: () => void) => {
			const bucket = listeners.get(type) ?? new Set();
			bucket.add(listener);
			listeners.set(type, bucket);
		}),
		removeEventListener: vi.fn((type: string, listener: () => void) => {
			listeners.get(type)?.delete(listener);
		}),
		...overrides,
	};

	return { host, listeners };
}

describe("POSTHOG_INIT_OPTIONS", () => {
	it("disables surveys, recorder, and dead-clicks while keeping web vitals", () => {
		expect(POSTHOG_INIT_OPTIONS.disable_surveys).toBe(true);
		expect(POSTHOG_INIT_OPTIONS.disable_session_recording).toBe(true);
		expect(POSTHOG_INIT_OPTIONS.capture_dead_clicks).toBe(false);
		expect(POSTHOG_INIT_OPTIONS.capture_performance).toEqual({
			web_vitals: true,
			network_timing: true,
		});
		expect(POSTHOG_INIT_OPTIONS.defaults).toBe("2026-08-30");
	});
});

describe("createCaptureQueue", () => {
	it("holds captures until PostHog is ready, then flushes once", () => {
		const queue = createCaptureQueue();
		const posthog = { capture: vi.fn() };

		queue.capture("blog_post_viewed", { post_title: "Hello" });
		queue.capture("home_cta_clicked");
		expect(posthog.capture).not.toHaveBeenCalled();

		queue.flush(posthog);
		expect(posthog.capture).toHaveBeenCalledTimes(2);
		expect(posthog.capture).toHaveBeenNthCalledWith(1, "blog_post_viewed", {
			post_title: "Hello",
		});
		expect(posthog.capture).toHaveBeenNthCalledWith(
			2,
			"home_cta_clicked",
			undefined,
		);

		queue.flush(posthog);
		expect(posthog.capture).toHaveBeenCalledTimes(2);
	});
});

describe("scheduleWhenIdleOrInteractive", () => {
	it("runs on requestIdleCallback and only once", () => {
		let idleCallback: (() => void) | undefined;
		const { host, listeners } = createHost({
			requestIdleCallback: vi.fn(
				(callback: () => void, options?: { timeout: number }) => {
					expect(options?.timeout).toBe(POSTHOG_IDLE_TIMEOUT_MS);
					idleCallback = callback;
					return 7;
				},
			),
			cancelIdleCallback: vi.fn(),
			setTimeout: vi.fn(() => 1),
		});
		const run = vi.fn();

		scheduleWhenIdleOrInteractive(run, host);

		expect(run).not.toHaveBeenCalled();
		expect(host.setTimeout).not.toHaveBeenCalled();
		idleCallback?.();
		idleCallback?.();
		listeners.get("pointerdown")?.forEach((listener) => listener());

		expect(run).toHaveBeenCalledTimes(1);
		expect(host.cancelIdleCallback).toHaveBeenCalledWith(7);
		expect(host.removeEventListener).toHaveBeenCalled();
	});

	it("runs on the first pointerdown before idle", () => {
		const { host, listeners } = createHost({
			requestIdleCallback: vi.fn(() => 3),
			cancelIdleCallback: vi.fn(),
			setTimeout: vi.fn(() => 1),
		});
		const run = vi.fn();

		scheduleWhenIdleOrInteractive(run, host);
		listeners.get("pointerdown")?.forEach((listener) => listener());

		expect(run).toHaveBeenCalledTimes(1);
		expect(host.cancelIdleCallback).toHaveBeenCalledWith(3);
	});

	it("falls back to setTimeout when requestIdleCallback is missing", () => {
		let timeoutCallback: (() => void) | undefined;
		const { host } = createHost({
			setTimeout: vi.fn((callback: () => void, ms: number) => {
				expect(ms).toBe(POSTHOG_IDLE_TIMEOUT_MS);
				timeoutCallback = callback;
				return 11;
			}),
		});
		const run = vi.fn();

		scheduleWhenIdleOrInteractive(run, host);

		expect(run).not.toHaveBeenCalled();
		timeoutCallback?.();
		expect(run).toHaveBeenCalledTimes(1);
		expect(host.clearTimeout).toHaveBeenCalledWith(11);
	});
});

describe("scheduleAfterLoadThenIdle", () => {
	it("does not idle until the load event when the document is still loading", () => {
		let idleCallback: (() => void) | undefined;
		const { host, listeners } = createHost({
			document: { readyState: "loading" },
			requestIdleCallback: vi.fn((callback: () => void) => {
				idleCallback = callback;
				return 4;
			}),
			cancelIdleCallback: vi.fn(),
			setTimeout: vi.fn(() => 1),
		});
		const run = vi.fn();

		scheduleAfterLoadThenIdle(run, host);

		expect(host.requestIdleCallback).not.toHaveBeenCalled();
		expect(run).not.toHaveBeenCalled();

		listeners.get("load")?.forEach((listener) => listener());
		expect(host.requestIdleCallback).toHaveBeenCalledTimes(1);
		expect(run).not.toHaveBeenCalled();

		idleCallback?.();
		expect(run).toHaveBeenCalledTimes(1);
	});

	it("idles immediately when the document is already complete", () => {
		let idleCallback: (() => void) | undefined;
		const { host } = createHost({
			document: { readyState: "complete" },
			requestIdleCallback: vi.fn((callback: () => void) => {
				idleCallback = callback;
				return 6;
			}),
			cancelIdleCallback: vi.fn(),
			setTimeout: vi.fn(() => 1),
		});
		const run = vi.fn();

		scheduleAfterLoadThenIdle(run, host);

		expect(host.addEventListener).not.toHaveBeenCalledWith(
			"load",
			expect.any(Function),
			expect.anything(),
		);
		idleCallback?.();
		expect(run).toHaveBeenCalledTimes(1);
	});
});

describe("createDeferredSessionRecording", () => {
	it("does not start recording until the first user interaction", () => {
		const { host } = createHost();
		const recorder = { startSessionRecording: vi.fn() };
		const deferred = createDeferredSessionRecording(host);

		deferred.attach(recorder);
		expect(recorder.startSessionRecording).not.toHaveBeenCalled();
	});

	it("starts recording on pointerdown after attach", () => {
		const { host, listeners } = createHost();
		const recorder = { startSessionRecording: vi.fn() };
		const deferred = createDeferredSessionRecording(host);

		deferred.attach(recorder);
		listeners.get("pointerdown")?.forEach((listener) => listener());

		expect(recorder.startSessionRecording).toHaveBeenCalledTimes(1);
	});

	it("starts recording on attach when the user already interacted", () => {
		const { host, listeners } = createHost();
		const recorder = { startSessionRecording: vi.fn() };
		const deferred = createDeferredSessionRecording(host);

		listeners.get("wheel")?.forEach((listener) => listener());
		expect(recorder.startSessionRecording).not.toHaveBeenCalled();

		deferred.attach(recorder);
		expect(recorder.startSessionRecording).toHaveBeenCalledTimes(1);

		listeners.get("keydown")?.forEach((listener) => listener());
		expect(recorder.startSessionRecording).toHaveBeenCalledTimes(1);
	});

	it("does not treat hash-target auto-scroll as interaction", () => {
		const { host, listeners } = createHost();
		const recorder = { startSessionRecording: vi.fn() };
		const deferred = createDeferredSessionRecording(host);

		deferred.attach(recorder);
		listeners.get("scroll")?.forEach((listener) => listener());

		expect(recorder.startSessionRecording).not.toHaveBeenCalled();
	});
});

describe("bootPostHog", () => {
	it("inits without starting session recording", async () => {
		let config: PostHogInitConfig | undefined;
		const posthog: PostHogClient = {
			init: vi.fn((_apiKey, nextConfig) => {
				config = nextConfig;
			}),
			capture: vi.fn(),
			startSessionRecording: vi.fn(),
		};
		const queue = createCaptureQueue();
		queue.capture("blog_post_viewed", { post_url: "/blog/hello" });
		const assignWindow = vi.fn();
		const onReady = vi.fn();

		await bootPostHog({
			apiKey: "phc_test",
			apiHost: "https://us.i.posthog.com",
			load: async () => ({ posthog }),
			assignWindow,
			queue,
			onReady,
		});

		expect(posthog.init).toHaveBeenCalledWith("phc_test", {
			api_host: "https://us.i.posthog.com",
			defaults: "2026-08-30",
			disable_surveys: true,
			disable_session_recording: true,
			capture_dead_clicks: false,
			capture_performance: { web_vitals: true, network_timing: true },
		});
		expect(config).not.toHaveProperty("loaded");
		expect(posthog.startSessionRecording).not.toHaveBeenCalled();
		expect(assignWindow).toHaveBeenCalledWith(posthog);
		expect(posthog.capture).toHaveBeenCalledWith("blog_post_viewed", {
			post_url: "/blog/hello",
		});
		expect(onReady).toHaveBeenCalledWith(posthog);
	});
});

describe("posthog entry script", () => {
	it("does not statically import posthog-js so the recorder can stay off the critical path", () => {
		const source = readFileSync(
			path.resolve(process.cwd(), "src/scripts/posthog.ts"),
			"utf8",
		);

		expect(source).not.toMatch(
			/import\s+\{[^}]*posthog[^}]*\}\s+from\s+["']posthog-js["']/,
		);
		expect(source).toMatch(/import\(\s*["']posthog-js["']\s*\)/);
		expect(source).toContain("scheduleAfterLoadThenIdle");
		expect(source).toContain("createDeferredSessionRecording");
		expect(source).not.toContain("scheduleWhenIdleOrInteractive");
		expect(source).not.toMatch(/startSessionRecording\(\)/);
	});
});
