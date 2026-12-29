export const POSTHOG_IDLE_TIMEOUT_MS = 2500;

export const POSTHOG_INIT_OPTIONS = {
	defaults: "2026-08-30",
	disable_surveys: true,
	disable_session_recording: true,
	capture_dead_clicks: false,
	capture_performance: {
		web_vitals: true,
		network_timing: true,
	},
} as const;

const INTERACTION_EVENTS = ["pointerdown", "keydown", "touchstart"] as const;
const RECORDING_INTERACTION_EVENTS = [
	"pointerdown",
	"keydown",
	"wheel",
] as const;

export type IdleSchedulerHost = {
	requestIdleCallback?: (
		callback: () => void,
		options?: { timeout: number },
	) => number;
	cancelIdleCallback?: (id: number) => void;
	setTimeout: (callback: () => void, ms: number) => number;
	clearTimeout: (id: number) => void;
	addEventListener: EventTarget["addEventListener"];
	removeEventListener: EventTarget["removeEventListener"];
};

export type LoadSchedulerHost = IdleSchedulerHost & {
	document?: { readyState: string };
};

export type CaptureSink = {
	capture: (event: string, properties?: Record<string, unknown>) => void;
};

export type PostHogRecorder = {
	startSessionRecording: () => void;
};

export type PostHogInitConfig = {
	api_host: string;
	defaults: "2026-08-30";
	disable_surveys: true;
	disable_session_recording: true;
	capture_dead_clicks: false;
	capture_performance: {
		web_vitals: true;
		network_timing: true;
	};
};

export type PostHogClient = CaptureSink &
	PostHogRecorder & {
		init: (apiKey: string, config: PostHogInitConfig) => unknown;
	};

type QueuedCapture = {
	event: string;
	properties?: Record<string, unknown>;
};

export function createCaptureQueue() {
	const items: QueuedCapture[] = [];

	return {
		capture(event: string, properties?: Record<string, unknown>) {
			items.push({ event, properties });
		},
		flush(posthog: CaptureSink) {
			for (const item of items) {
				posthog.capture(item.event, item.properties);
			}
			items.length = 0;
		},
	};
}

export function scheduleWhenIdleOrInteractive(
	callback: () => void,
	host: IdleSchedulerHost,
	timeoutMs = POSTHOG_IDLE_TIMEOUT_MS,
): void {
	let ran = false;
	let idleHandle: number | undefined;
	let timeoutHandle: ReturnType<IdleSchedulerHost["setTimeout"]> | undefined;

	const run = () => {
		if (ran) {
			return;
		}
		ran = true;
		cleanup();
		callback();
	};

	function cleanup() {
		if (idleHandle !== undefined) {
			host.cancelIdleCallback?.(idleHandle);
		}
		if (timeoutHandle !== undefined) {
			host.clearTimeout(timeoutHandle);
		}
		for (const type of INTERACTION_EVENTS) {
			host.removeEventListener(type, run);
		}
	}

	if (typeof host.requestIdleCallback === "function") {
		idleHandle = host.requestIdleCallback(run, { timeout: timeoutMs });
	} else {
		timeoutHandle = host.setTimeout(run, timeoutMs);
	}

	for (const type of INTERACTION_EVENTS) {
		host.addEventListener(type, run, { once: true, passive: true });
	}
}

/**
 * posthog-js 本体は `load` のあと idle（または最初の操作）まで読まない。
 * 静的ページでは load 時点で LCP 候補はほぼ確定している。
 */
export function scheduleAfterLoadThenIdle(
	callback: () => void,
	host: LoadSchedulerHost,
	timeoutMs = POSTHOG_IDLE_TIMEOUT_MS,
): void {
	const start = () => {
		scheduleWhenIdleOrInteractive(callback, host, timeoutMs);
	};

	if (host.document?.readyState === "complete") {
		start();
		return;
	}

	host.addEventListener("load", start, { once: true });
}

/**
 * recorder は最初の pointerdown / keydown / wheel まで読まない。
 * `scroll` は使わない。`/slides/#slide-group-…` のような見出し直リンクで
 * ブラウザーが自動スクロールすると、操作なしに発火する。
 * キーボード操作は keydown、タッチは pointerdown で拾う。
 * 操作が boot より先でも、attach 時にまとめて開始する。
 */
export function createDeferredSessionRecording(host: IdleSchedulerHost) {
	let client: PostHogRecorder | undefined;
	let interacted = false;
	let started = false;

	const tryStart = () => {
		if (started || !interacted || !client) {
			return;
		}
		started = true;
		cleanup();
		client.startSessionRecording();
	};

	const onInteract = () => {
		interacted = true;
		tryStart();
	};

	function cleanup() {
		for (const type of RECORDING_INTERACTION_EVENTS) {
			host.removeEventListener(type, onInteract);
		}
	}

	for (const type of RECORDING_INTERACTION_EVENTS) {
		host.addEventListener(type, onInteract, { once: true, passive: true });
	}

	return {
		attach(recorder: PostHogRecorder) {
			client = recorder;
			tryStart();
		},
	};
}

export async function bootPostHog(options: {
	apiKey: string;
	apiHost: string;
	load: () => Promise<{ posthog: PostHogClient }>;
	assignWindow: (client: PostHogClient) => void;
	queue: ReturnType<typeof createCaptureQueue>;
	onReady?: (client: PostHogClient) => void;
}): Promise<void> {
	const { posthog } = await options.load();
	posthog.init(options.apiKey, {
		api_host: options.apiHost,
		...POSTHOG_INIT_OPTIONS,
	});
	options.assignWindow(posthog);
	options.queue.flush(posthog);
	options.onReady?.(posthog);
}
