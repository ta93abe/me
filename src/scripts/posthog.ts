import {
	bootPostHog,
	createCaptureQueue,
	createDeferredSessionRecording,
	scheduleAfterLoadThenIdle,
	type IdleSchedulerHost,
	type LoadSchedulerHost,
} from "./posthog-boot";

const apiKey = import.meta.env.PUBLIC_POSTHOG_PROJECT_TOKEN;
const apiHost =
	import.meta.env.PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";

if (import.meta.env.PROD && apiKey) {
	const queue = createCaptureQueue();
	const recording = createDeferredSessionRecording(
		window as unknown as IdleSchedulerHost,
	);
	window.posthog = {
		capture: (event, properties) => {
			queue.capture(event, properties);
		},
	};

	scheduleAfterLoadThenIdle(
		() => {
			void bootPostHog({
				apiKey,
				apiHost,
				load: () => import("posthog-js"),
				assignWindow: (client) => {
					window.posthog = client;
				},
				queue,
				onReady: (client) => {
					recording.attach(client);
				},
			}).catch(() => {
				// posthog-js の読み込みに失敗してもページ動作は止めない
			});
		},
		window as unknown as LoadSchedulerHost,
	);
}
