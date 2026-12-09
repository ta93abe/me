import { Marked } from "marked";
import { parse } from "node-html-parser";

const marked = new Marked({ gfm: true });

const UNSAFE_SELECTOR =
	"script, style, iframe, object, embed, noscript, link, meta, svg, math, base, form, input, button, textarea, select, template, applet, frame, frameset";

const URL_ATTRS = new Set([
	"href",
	"src",
	"action",
	"formaction",
	"poster",
	"data",
	"xlink:href",
	"background",
	"ping",
	"cite",
	"longdesc",
]);

const SAFE_URL_SCHEME = /^(?:https?|mailto):/;
const SAFE_DATA_IMAGE_URL = /^data:image\/(?:png|jpeg|jpg|gif|webp);base64,/;
const HAS_URL_SCHEME = /^[a-z][a-z0-9+.-]*:/;

function fromSafeCodePoint(code: number): string {
	if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
		return "";
	}
	return String.fromCodePoint(code);
}

function decodeHtmlEntities(value: string): string {
	return value
		.replace(/&colon;/gi, ":")
		.replace(/&tab;/gi, "\t")
		.replace(/&newline;/gi, "\n")
		.replace(/&#x([0-9a-fA-F]+);?/g, (_, hex: string) =>
			fromSafeCodePoint(Number.parseInt(hex, 16)),
		)
		.replace(/&#(\d+);?/g, (_, dec: string) =>
			fromSafeCodePoint(Number.parseInt(dec, 10)),
		);
}

function stripUrlNoise(value: string): string {
	let result = "";
	for (const char of value) {
		const code = char.codePointAt(0) ?? 0;
		if (
			code <= 0x20 ||
			code === 0x7f ||
			code === 0xa0 ||
			code === 0x200b ||
			code === 0xfeff ||
			code === 0xfffd
		) {
			continue;
		}
		result += char;
	}
	return result;
}

function isDangerousUrl(value: string): boolean {
	const normalized = stripUrlNoise(decodeHtmlEntities(value)).toLowerCase();
	if (normalized.length === 0) {
		return false;
	}
	if (!HAS_URL_SCHEME.test(normalized)) {
		return false;
	}
	return (
		!SAFE_URL_SCHEME.test(normalized) && !SAFE_DATA_IMAGE_URL.test(normalized)
	);
}

function isDangerousSrcset(value: string): boolean {
	return value.split(",").some((part) => {
		const url = part.trim().split(/\s+/)[0] ?? "";
		return url.length > 0 && isDangerousUrl(url);
	});
}

export function sanitizeFeedHtml(html: string): string {
	const root = parse(html, { comment: false });
	for (const node of root.querySelectorAll(UNSAFE_SELECTOR)) {
		node.remove();
	}
	for (const node of root.querySelectorAll("*")) {
		for (const [name, value] of Object.entries(node.attributes)) {
			const attr = name.toLowerCase();
			if (attr.startsWith("on") || attr === "style" || attr === "srcdoc") {
				node.removeAttribute(name);
				continue;
			}
			if (attr === "srcset" && isDangerousSrcset(value)) {
				node.removeAttribute(name);
				continue;
			}
			if (URL_ATTRS.has(attr) && isDangerousUrl(value)) {
				node.removeAttribute(name);
			}
		}
	}
	return root.innerHTML;
}

export function renderFeedHtml(markdown: string): string {
	const html = marked.parse(markdown, { async: false }) as string;
	return sanitizeFeedHtml(html);
}
