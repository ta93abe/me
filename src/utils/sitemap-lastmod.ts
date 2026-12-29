import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { parseFrontmatter } from "@astrojs/markdown-remark";

import { gadgetSlugFromPath } from "../lib/gadgets/gadgets.ts";
import { withTrailingSlash } from "./canonical.ts";

export type SitemapLastmodItem = {
	url: string;
	lastmod?: string;
};

/** 1 件 1 ファイル（TA-2152）。git log はディレクトリ単位で読む。 */
const GADGETS_DIR = "src/content/gadgets";
/** 1 件 1 ファイル（TA-2152）。git log はディレクトリ単位で読む。 */
const TALKS_DIR = "src/content/talks";
const SLIDES_DECKS_DIR = "src/slides/decks";
const SLIDES_INDEX_SOURCE = "src/pages/slides/index.astro";

/** ページのテンプレートと、そのページが読む `src/content/` の MDX（TA-2152）。git log はまとめて読む。 */
const STATIC_PAGE_SOURCES = [
	{
		pathname: "/",
		sources: [
			"src/pages/index.astro",
			"src/components/landing",
			"src/content/blog",
			"src/content/works",
			"src/content/talks",
			"src/content/links",
		],
	},
	{
		pathname: "/about/",
		sources: [
			"src/pages/about.astro",
			"src/content/pages/about.mdx",
			"src/content/works",
			"src/content/talks",
			"src/content/links",
		],
	},
	{
		pathname: "/works/",
		sources: ["src/pages/works.astro", "src/content/works"],
	},
	{
		pathname: "/contact/",
		sources: ["src/pages/contact.astro", "src/content/links"],
	},
	{
		pathname: "/links/",
		sources: ["src/pages/links.astro", "src/content/links"],
	},
	{
		pathname: "/tools/",
		sources: [
			"src/pages/tools.astro",
			"src/content/tools",
			"src/content/pages/tools.mdx",
		],
	},
] as const;

export function toW3cLastmod(date: Date | string): string {
	const value = date instanceof Date ? date : new Date(date);
	if (Number.isNaN(value.getTime())) {
		throw new TypeError(`Invalid lastmod date: ${String(date)}`);
	}
	return value.toISOString();
}

function sitemapPathname(url: string): string {
	return withTrailingSlash(new URL(url).pathname);
}

export type StaticSitemapFilterOptions = {
	rootDir?: string;
};

function readMdxFrontmatter(text: string): Record<string, unknown> {
	try {
		return parseFrontmatter(text).frontmatter as Record<string, unknown>;
	} catch {
		return {};
	}
}

/** sitemap-0 用。`/blog/` は sitemap-blog.xml の責務。 */
export function includeInStaticSitemap(
	page: string,
	options: StaticSitemapFilterOptions = {},
): boolean {
	if (page.includes("/print") || page.includes("/og/")) {
		return false;
	}

	const pathname = sitemapPathname(page);
	if (pathname.startsWith("/blog/")) {
		return false;
	}

	const rootDir = options.rootDir ?? process.cwd();
	const gadgetSlug = gadgetSlugFromPath(pathname);
	if (gadgetSlug) {
		return isIndexableGadgetFile(rootDir, gadgetSlug);
	}

	const slideMatch = pathname.match(/^\/slides\/([^/]+)\/$/);
	if (slideMatch?.[1]) {
		return !isUnlistedSlideSlug(rootDir, slideMatch[1]);
	}

	return true;
}

function parseFrontmatterDate(raw: unknown): Date | undefined {
	if (raw instanceof Date) {
		return Number.isNaN(raw.getTime()) ? undefined : raw;
	}
	if (typeof raw !== "string") {
		return undefined;
	}
	const value = raw.trim();
	if (!value) {
		return undefined;
	}
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return undefined;
	}
	return date;
}

function maxDate(dates: Array<Date | undefined>): Date | undefined {
	let latest: Date | undefined;
	for (const date of dates) {
		if (!date) {
			continue;
		}
		if (!latest || date.getTime() > latest.getTime()) {
			latest = date;
		}
	}
	return latest;
}

function gitStdout(
	rootDir: string,
	args: readonly string[],
): string | undefined {
	try {
		const stdout = execFileSync("git", args, {
			cwd: rootDir,
			encoding: "utf8",
			stdio: ["ignore", "pipe", "ignore"],
		}).trim();
		return stdout || undefined;
	} catch {
		return undefined;
	}
}

/** depth=1 の clone ではどのファイルも HEAD 時刻になるので lastmod に使わない。 */
function isShallowGitRepository(rootDir: string): boolean {
	return (
		gitStdout(rootDir, ["rev-parse", "--is-shallow-repository"]) === "true"
	);
}

function tryUnshallowGitRepository(rootDir: string): void {
	if (!isShallowGitRepository(rootDir)) {
		return;
	}
	try {
		execFileSync("git", ["fetch", "--unshallow"], {
			cwd: rootDir,
			stdio: "ignore",
		});
	} catch {
		// origin が無い・ネットワーク不可。readGitLastmod が省略する。
	}
}

function readGitLastmod(
	relativePaths: string | readonly string[],
	rootDir: string,
	shallow: boolean,
): Date | undefined {
	if (shallow) {
		return undefined;
	}

	const iso = gitStdout(rootDir, [
		"log",
		"-1",
		"--format=%cI",
		"--",
		...(typeof relativePaths === "string" ? [relativePaths] : relativePaths),
	]);
	if (!iso) {
		return undefined;
	}
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) {
		return undefined;
	}
	return date;
}

function setLastmod(
	lastmodByPath: Map<string, string>,
	pathname: string,
	date: Date | undefined,
): void {
	if (!date) {
		return;
	}
	lastmodByPath.set(pathname, toW3cLastmod(date));
}

/** `src/content/gadgets/<slug>.mdx` の frontmatter に `indexable: true` があるときだけ sitemap に載せる。 */
function isIndexableGadgetFile(rootDir: string, slug: string): boolean {
	try {
		const text = readFileSync(
			path.join(rootDir, GADGETS_DIR, `${slug}.mdx`),
			"utf8",
		);
		return readMdxFrontmatter(text).indexable === true;
	} catch {
		return false;
	}
}

function isUnlistedSlideSlug(rootDir: string, slug: string): boolean {
	const directPath = path.join(rootDir, SLIDES_DECKS_DIR, `${slug}.mdx`);
	try {
		const frontmatter = readMdxFrontmatter(readFileSync(directPath, "utf8"));
		if (
			typeof frontmatter.slug === "string" &&
			frontmatter.slug.trim() === slug
		) {
			return frontmatter.unlisted === true;
		}
	} catch {
		// ファイル名と slug が異なるフィクスチャは走査へフォールバック
	}
	return readUnlistedSlideSlugs(rootDir).has(slug);
}

function readUnlistedSlideSlugs(rootDir: string): Set<string> {
	const slugs = new Set<string>();
	for (const slide of readSlideDates(rootDir, { includeUnlisted: true })) {
		if (slide.unlisted) {
			slugs.add(slide.slug);
		}
	}
	return slugs;
}

function readSlideDates(
	rootDir: string,
	options: { includeUnlisted?: boolean } = {},
): Array<{ slug: string; lastmod: Date; unlisted: boolean }> {
	const decksDir = path.join(rootDir, SLIDES_DECKS_DIR);
	let files: string[] = [];
	try {
		files = readdirSync(decksDir);
	} catch {
		return [];
	}

	const slides: Array<{ slug: string; lastmod: Date; unlisted: boolean }> = [];
	for (const file of files) {
		if (!file.endsWith(".mdx")) {
			continue;
		}
		const text = readFileSync(path.join(decksDir, file), "utf8");
		const frontmatter = readMdxFrontmatter(text);
		const slug =
			typeof frontmatter.slug === "string"
				? frontmatter.slug.trim()
				: undefined;
		const lastmod = parseFrontmatterDate(
			frontmatter.updated ?? frontmatter.date,
		);
		if (!slug || !lastmod) {
			continue;
		}
		const unlisted = frontmatter.unlisted === true;
		if (unlisted && !options.includeUnlisted) {
			continue;
		}
		slides.push({ slug, lastmod, unlisted });
	}
	return slides;
}

function readTalkDates(rootDir: string): Date[] {
	const talksDir = path.join(rootDir, TALKS_DIR);
	let files: string[] = [];
	try {
		files = readdirSync(talksDir);
	} catch {
		return [];
	}
	const dates: Date[] = [];
	for (const file of files) {
		if (!file.endsWith(".mdx")) {
			continue;
		}
		const text = readFileSync(path.join(talksDir, file), "utf8");
		const frontmatter = readMdxFrontmatter(text);
		const date = parseFrontmatterDate(frontmatter.date);
		if (date) {
			dates.push(date);
		}
	}
	return dates;
}

function lastmodForPath(
	pathname: string,
	lastmodByPath: ReadonlyMap<string, string>,
): string | undefined {
	const exact = lastmodByPath.get(pathname);
	if (exact) {
		return exact;
	}
	if (pathname.startsWith("/gadgets/")) {
		return lastmodByPath.get("/gadgets/");
	}
	if (pathname.startsWith("/slides/")) {
		return lastmodByPath.get("/slides/");
	}
	return undefined;
}

export function applyStaticSitemapLastmod(
	item: SitemapLastmodItem,
	lastmodByPath: ReadonlyMap<string, string>,
): SitemapLastmodItem {
	const lastmod = lastmodForPath(sitemapPathname(item.url), lastmodByPath);
	const next: SitemapLastmodItem = { ...item };
	delete next.lastmod;
	if (lastmod) {
		next.lastmod = lastmod;
	}
	return next;
}

/** sitemap-0.xml の lastmod。git / frontmatter / データの実更新日だけ。ビルド時刻は使わない。 */
export function createStaticSitemapSerializer(
	options: {
		rootDir?: string;
	} = {},
): (item: SitemapLastmodItem) => SitemapLastmodItem {
	const rootDir = options.rootDir ?? process.cwd();
	tryUnshallowGitRepository(rootDir);
	const shallow = isShallowGitRepository(rootDir);
	const lastmodByPath = new Map<string, string>();

	for (const page of STATIC_PAGE_SOURCES) {
		setLastmod(
			lastmodByPath,
			page.pathname,
			readGitLastmod(page.sources, rootDir, shallow),
		);
	}

	setLastmod(
		lastmodByPath,
		"/gadgets/",
		readGitLastmod(GADGETS_DIR, rootDir, shallow),
	);
	setLastmod(
		lastmodByPath,
		"/talks/",
		readGitLastmod(TALKS_DIR, rootDir, shallow) ??
			maxDate(readTalkDates(rootDir)),
	);

	const slides = readSlideDates(rootDir);
	setLastmod(
		lastmodByPath,
		"/slides/",
		maxDate([
			...slides.map((slide) => slide.lastmod),
			readGitLastmod(SLIDES_INDEX_SOURCE, rootDir, shallow),
		]),
	);
	for (const slide of slides) {
		setLastmod(lastmodByPath, `/slides/${slide.slug}/`, slide.lastmod);
	}

	return (item) => applyStaticSitemapLastmod(item, lastmodByPath);
}
