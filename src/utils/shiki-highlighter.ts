import { createHighlighter, createJavaScriptRegexEngine } from "shiki";

/**
 * スライドとブログで共有する Shiki ハイライター。
 * 全 bundledLanguages を読むと CI の 5s timeout を超えるので、使う言語だけ渡す。
 * 未知の言語はスライドが javascript、ブログが text に落とす。
 */
export const SHIKI_LANGS = [
	"typescript",
	"javascript",
	"tsx",
	"jsx",
	"json",
	"bash",
	"shellscript",
	"html",
	"css",
	"markdown",
	"python",
	"go",
	"rust",
	"yaml",
	"toml",
	// ブログで使う言語（TA-2760）
	"sql",
	"diff",
	"dockerfile",
	"hcl",
	"graphql",
] as const;

export const SHIKI_THEMES = ["min-dark", "min-light"] as const;

let highlighterPromise: ReturnType<typeof createHighlighter> | undefined;

export function sharedShikiHighlighter() {
	if (!highlighterPromise) {
		highlighterPromise = createHighlighter({
			themes: [...SHIKI_THEMES],
			langs: [...SHIKI_LANGS],
			// Cloudflare / workerd は Oniguruma の WASM を instantiate できない
			engine: createJavaScriptRegexEngine(),
		}).catch((error) => {
			highlighterPromise = undefined;
			throw error;
		});
	}
	return highlighterPromise;
}
