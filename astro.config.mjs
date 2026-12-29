// @ts-check

import path from "node:path";
import { fileURLToPath } from "node:url";

import cloudflare from "@astrojs/cloudflare";
import { unified } from "@astrojs/markdown-remark";
import mdx from "@astrojs/mdx";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, logHandlers, sessionDrivers } from "astro/config";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import subsetFont from "subset-font";

import { PAGE_ALIASES } from "./src/config/redirects.ts";
import { rehypeBlogHeadingAnchors } from "./src/lib/content/rehype-blog-heading-anchors.ts";
import { rehypeMarkMath } from "./src/lib/content/rehype-mark-math.ts";
import { remarkBlogEmbeds } from "./src/lib/content/remark-blog-embeds.ts";
import { RETIRED_SITE_PREFIXES } from "./src/lib/content/retired-paths.ts";
import { copySlideMedia } from "./src/slides/copy-media.ts";
import { remarkSlideGuard } from "./src/slides/mdx/remark-slide-guard.ts";
import { remarkSlides } from "./src/slides/mdx/remark-slides.ts";
import { optionalFontDisplayPlugin } from "./src/utils/optional-font-display.ts";
import { rehypeCodeHighlight } from "./src/utils/rehype-code-highlight.ts";
import {
	createStaticSitemapSerializer,
	includeInStaticSitemap,
} from "./src/utils/sitemap-lastmod.ts";
import { subsetJapaneseWebfonts } from "./src/utils/webfont-subset.ts";

/** @type {string[]} */
let subsetReferenceDirs = [];

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(rootDir, "public");
const sitemapSerialize = createStaticSitemapSerializer({
	rootDir,
});

const retiredRedirects = Object.fromEntries(
	RETIRED_SITE_PREFIXES.map((prefix) => [prefix, "/"]),
);

/**
 * Astro の CspResourceEntry 相当。
 * `import('astro').CspResourceEntry` は公開エントリから export されないためローカルで定義する。
 *
 * @typedef {{ resource: string; kind: "element" | "attribute" | "default" }} CspResourceObject
 * @typedef {string | CspResourceObject} CspResourceEntry
 */

/** @type {CspResourceEntry[]} */
const cspStyleResources = [
	{ resource: "'self'", kind: "element" },
	{ resource: "'unsafe-inline'", kind: "attribute" },
];

/** @type {CspResourceEntry[]} */
const cspScriptResources = [
	{ resource: "'self'", kind: "element" },
	// PostHog（必要時の remote bundle）と Cloudflare Web Analytics beacon
	{ resource: "https://*.i.posthog.com", kind: "element" },
	{ resource: "https://static.cloudflareinsights.com", kind: "element" },
];

// https://astro.build/config
export default defineConfig({
	site: "https://ta93abe.com",
	// Astro 7 の trailingSlash: "always" は dev で不一致 URL を 404 reject する。
	// 本番の 301 は middleware と Worker で行う。
	adapter: cloudflare({
		// IMAGES は公開 R2 `me-images` のバインディング名なので Cloudflare Images と混ぜない
		imageService: "compile",
		// OG / resvg / satori は Node 前提のプリレンダー
		prerenderEnvironment: "node",
	}),
	// セッションは使わない。SESSION KV を自動で増やさない
	session: {
		driver: sessionDrivers.lruCache(),
	},
	integrations: [
		sitemap({
			filter: (page) => includeInStaticSitemap(page, { rootDir }),
			serialize(item) {
				return sitemapSerialize(item);
			},
		}),
		react(),
		// ブログ記事とスライドのデッキ（MDX）。プラグインは markdown.processor から継承する。
		mdx(),
		{
			// 日本語 woff2 をサイトで使う文字だけにする（TA-2173）
			name: "subset-japanese-webfonts",
			hooks: {
				"astro:config:done": ({ config }) => {
					// CSS を改名したらサーバーバンドル（SSR ページとアセット一覧）の参照も直す
					subsetReferenceDirs = [fileURLToPath(config.build.server)];
				},
				"astro:build:done": async ({ dir, logger }) => {
					const result = await subsetJapaneseWebfonts(
						fileURLToPath(dir),
						(font, text) => subsetFont(font, text, { targetFormat: "woff2" }),
						subsetReferenceDirs,
					);
					const before = result.fonts.reduce(
						(sum, f) => sum + f.beforeBytes,
						0,
					);
					const after = result.fonts.reduce((sum, f) => sum + f.afterBytes, 0);
					logger.info(
						`${result.fonts.length} fonts, ${result.chars} chars: ${Math.round(before / 1024)}KB -> ${Math.round(after / 1024)}KB; css ${result.css.map(([from, to]) => `${from} -> ${to}`).join(", ")}`,
					);
				},
			},
		},
		{
			name: "slide-deck-media",
			hooks: {
				"astro:server:setup": async () => {
					await copySlideMedia(publicDir);
				},
				"astro:build:start": async () => {
					await copySlideMedia(publicDir);
				},
			},
		},
	],
	redirects: {
		...retiredRedirects,
		...PAGE_ALIASES,
	},
	build: {
		// 記事 CSS を Layout から外したうえで always。@font-face は Layout /
		// SlideDeck が `?url` で外部のまま読む（サブセットが HTML の日本語
		// woff2 を拒否し、差し替えで style-src ハッシュが壊れるため）。
		inlineStylesheets: "always",
	},
	compressHTML: true,
	prefetch: {
		prefetchAll: false,
		defaultStrategy: "hover",
	},
	// ブログ（src/content/blog）とスライド（src/slides/decks）の MDX。
	// ハイライトは rehypeCodeHighlight で振り分ける（どちらも Shiki をクラス化。ブログは min-dark 固定、スライドはデッキの theme）。
	// どちらもクラスベースで、インライン style を出さない（ハッシュベース CSP と両立）。
	markdown: {
		syntaxHighlight: false,
		processor: unified({
			remarkPlugins: [
				remarkMath,
				remarkSlideGuard,
				remarkSlides,
				remarkBlogEmbeds,
			],
			rehypePlugins: [
				[rehypeKatex, { strict: "ignore" }],
				// 数式のある記事だけ KaTeX の CSS を読むための印（TA-2763）
				rehypeMarkMath,
				rehypeCodeHighlight,
				// ブログの h2 / h3 に共有リンクを付ける（TA-2762）
				rehypeBlogHeadingAnchors,
			],
			// 原稿の引用符をそのまま出す
			smartypants: false,
		}),
	},
	// エージェント向けは `astro dev --json` / `pnpm dev:json` を使う
	logger: logHandlers.console(),
	// Astro 7.1: ハッシュベース CSP + style-src-attr / script-src-elem
	// strict-dynamic は 'self' を無効化するため使わない（/_astro/*.js がブロックされる）。
	// is:inline スクリプトはハッシュ対象外なので、クライアント script は bundled にする。
	// style-src-attr の unsafe-inline は --delay 等の CSS 変数属性用（Prism 自体は不要）。
	// 実行時注入の <style>（Paper Shaders / React island）はハッシュを足さず、
	// 静的 CSS と style[data-paper-shader] の先置きで注入自体を止める（TA-1483）。
	security: {
		csp: {
			algorithm: "SHA-256",
			directives: [
				"default-src 'self'",
				"object-src 'none'",
				"img-src 'self' data: blob: https:",
				"font-src 'self' data:",
				"media-src 'self' blob:",
				"connect-src 'self' https://*.i.posthog.com https://cloudflareinsights.com",
				// platform.twitter.com は <Tweet live />（ブログ）の iframe。widgets.js 自体はそのページだけ script-src に足す
				"frame-src 'self' https://www.youtube-nocookie.com https://open.spotify.com https://platform.twitter.com",
				"base-uri 'self'",
				"form-action 'self'",
				"worker-src 'self' blob:",
			],
			styleDirective: {
				resources: cspStyleResources,
			},
			scriptDirective: {
				resources: cspScriptResources,
			},
		},
	},
	vite: {
		plugins: [optionalFontDisplayPlugin(), tailwindcss()],
		build: {
			cssCodeSplit: true,
		},
	},
});
