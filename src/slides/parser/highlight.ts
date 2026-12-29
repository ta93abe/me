import type { Element } from "hast";
import type { ShikiTransformer } from "shiki";

import { parseCodeFenceMeta, type HighlightMeta } from "./code-meta.ts";

function rawMetaString(meta: Record<string, unknown> | undefined): string {
	const value = meta?.["__raw"];
	return typeof value === "string" ? value : "";
}

type TransformerMetaContext = {
	options: { meta?: Record<string, unknown> };
};

export type SlideHighlightOptions = {
	/**
	 * `{1|3-4}` のクリック送りを、全ステップの行を常時強調として扱う。
	 * クリックのないブログ向け（TA-2760）。
	 */
	flattenSteps?: boolean;
};

function flatten(parsed: HighlightMeta): HighlightMeta {
	if (parsed.steps.length === 0) {
		return parsed;
	}
	const lines = new Set([...parsed.always, ...parsed.steps.flat()]);
	return { always: [...lines].toSorted((a, b) => a - b), steps: [] };
}

export function transformerSlideHighlight(
	options: SlideHighlightOptions = {},
): ShikiTransformer {
	const cache = new WeakMap<object, HighlightMeta>();
	const getParsed = (ctx: TransformerMetaContext): HighlightMeta => {
		let parsed = cache.get(ctx);
		if (!parsed) {
			parsed = parseCodeFenceMeta(rawMetaString(ctx.options.meta));
			if (options.flattenSteps) {
				parsed = flatten(parsed);
			}
			cache.set(ctx, parsed);
		}
		return parsed;
	};

	return {
		name: "slide-highlight",
		pre(node) {
			const parsed = getParsed(this);
			if (parsed.always.length > 0 || parsed.steps.length > 0) {
				this.addClassToHast(node, "has-highlight");
			}
			if (parsed.steps.length > 0) {
				this.addClassToHast(node, "has-click-highlight");
			}
		},
		line(node: Element, line) {
			const parsed = getParsed(this);
			if (parsed.always.includes(line)) {
				this.addClassToHast(node, "line-highlighted");
			}
			const matchedSteps: string[] = [];
			for (const [step, lines] of parsed.steps.entries()) {
				if (lines.includes(line)) {
					matchedSteps.push(String(step));
				}
			}
			if (matchedSteps.length > 0) {
				node.properties = node.properties ?? {};
				node.properties["data-click-highlight"] = matchedSteps.join(",");
			}
		},
	};
}
