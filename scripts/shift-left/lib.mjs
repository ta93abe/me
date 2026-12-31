import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";

/** pnpm のサブコマンド。package.json の scripts ではない。 */
export const PNPM_BUILTINS = new Set([
	"add",
	"approve-builds",
	"audit",
	"bin",
	"config",
	"create",
	"dlx",
	"env",
	"exec",
	"help",
	"import",
	"init",
	"install",
	"link",
	"ls",
	"outdated",
	"pack",
	"prune",
	"publish",
	"rebuild",
	"remove",
	"rm",
	"root",
	"run",
	"store",
	"uninstall",
	"unlink",
	"up",
	"update",
	"upgrade",
	"why",
	"i",
	"ci",
]);

const PNPM_INVOCATION =
	/(?:^|[^A-Za-z0-9_-])pnpm(?:\s+run)?\s+([A-Za-z][A-Za-z0-9:_-]*)/g;

const GITHUB_ISSUE_INVITE =
	/GitHub Issues で.{0,60}Issue を作成|create (?:a |an )?GitHub [Ii]ssue|open (?:a |an )?GitHub [Ii]ssue|file (?:a |an )?GitHub [Ii]ssue/s;

const README_FORBIDDEN = [
	{ id: "linear-url", re: /linear\.app/i },
	{ id: "linear-word", re: /\bLinear\b/ },
	{ id: "posthog-token", re: /PUBLIC_POSTHOG_/ },
	{ id: "agents-md", re: /AGENTS\.md/ },
	{ id: "claude-md", re: /CLAUDE\.md/ },
	{ id: "workers-builds", re: /Workers Builds/i },
	{ id: "agent-howto", re: /エージェント向け/ },
];

const GRAPHITE_NAMES = new Set([
	".graphite",
	".graphitediff",
	".gt",
	"graphite.yaml",
	"graphite.yml",
]);

const ADR_FILE = /(?:^|\/)ADR-\d+[^/]*\.md$/i;
const ADR_DIR = /^(?:docs\/)?(?:adr|decisions)\//;

const MD_LINK = /(?<!!)\[(?:[^\]]*)\]\(([^)]+)\)/g;

/**
 * @param {string} markdown
 * @returns {string}
 */
export function stripMarkdownCode(markdown) {
	return markdown
		.replace(/```[\s\S]*?```/g, "")
		.replace(/~~~[\s\S]*?~~~/g, "")
		.replace(/`[^`]*`/g, "");
}

/**
 * @param {string} text
 * @returns {string[]}
 */
export function extractPnpmInvocations(text) {
	const found = [];
	for (const match of text.matchAll(PNPM_INVOCATION)) {
		const name = match[1];
		if (!PNPM_BUILTINS.has(name)) {
			found.push(name);
		}
	}
	return found;
}

/**
 * @param {{ path: string, text: string }[]} files
 * @param {Record<string, unknown>} scripts
 * @returns {{ file: string, script: string }[]}
 */
export function findUnknownPnpmScripts(files, scripts) {
	const known = new Set(Object.keys(scripts));
	const issues = [];
	for (const file of files) {
		for (const script of extractPnpmInvocations(file.text)) {
			if (!known.has(script)) {
				issues.push({ file: file.path, script });
			}
		}
	}
	return issues;
}

/**
 * @param {string} readme
 * @returns {string[]}
 */
export function findReadmeAudienceViolations(readme) {
	return README_FORBIDDEN.filter(({ re }) => re.test(readme)).map(
		({ id }) => id,
	);
}

/**
 * @param {string} text
 * @returns {boolean}
 */
export function invitesGithubIssues(text) {
	return GITHUB_ISSUE_INVITE.test(stripMarkdownCode(text));
}

/**
 * @param {string[]} relativePaths
 * @returns {string[]}
 */
export function findAdrDocuments(relativePaths) {
	return relativePaths.filter(
		(path) => ADR_FILE.test(path) || ADR_DIR.test(path),
	);
}

/**
 * @param {string[]} names
 * @returns {string[]}
 */
export function findGraphiteArtifacts(names) {
	return names.filter((name) => GRAPHITE_NAMES.has(name));
}

/**
 * @param {string} markdown
 * @returns {string[]}
 */
export function extractRelativeMdLinks(markdown) {
	const body = stripMarkdownCode(markdown);
	const hrefs = [];
	for (const match of body.matchAll(MD_LINK)) {
		const href = match[1].trim().split(/\s+/)[0].replace(/^<|>$/g, "");
		if (isFileRelativeHref(href)) {
			hrefs.push(href.split("#")[0]);
		}
	}
	return hrefs;
}

/**
 * @param {string} href
 * @returns {boolean}
 */
export function isFileRelativeHref(href) {
	if (!href || href.startsWith("#")) {
		return false;
	}
	if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
		return false;
	}
	if (href.startsWith("//") || href.startsWith("/")) {
		return false;
	}
	return true;
}

/**
 * @param {string} fromFile
 * @param {string} href
 * @param {string} root
 * @returns {string}
 */
export function resolveRepoLink(fromFile, href, root) {
	const fromDir = dirname(fromFile);
	return resolve(root, fromDir, href);
}

/**
 * @param {string} root
 * @param {string[]} relativeFiles
 * @param {(absPath: string) => boolean} exists
 * @returns {{ file: string, href: string, resolved: string }[]}
 */
export function findBrokenMdLinks(root, relativeFiles, exists) {
	const broken = [];
	for (const rel of relativeFiles) {
		const abs = join(root, rel);
		const text = readFileSync(abs, "utf8");
		for (const href of extractRelativeMdLinks(text)) {
			const resolved = resolveRepoLink(rel, href, root);
			if (
				!resolved.startsWith(resolve(root) + sep) &&
				resolved !== resolve(root)
			) {
				broken.push({ file: rel, href, resolved });
				continue;
			}
			if (!exists(resolved)) {
				broken.push({ file: rel, href, resolved });
			}
		}
	}
	return broken;
}

/**
 * @param {string} dir
 * @param {string} [prefix]
 * @returns {string[]}
 */
export function listFilesRecursive(dir, prefix = "") {
	const out = [];
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (
			entry.name === "node_modules" ||
			entry.name === ".git" ||
			entry.name === "dist" ||
			entry.name === ".astro"
		) {
			continue;
		}
		const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
		const abs = join(dir, entry.name);
		if (entry.isDirectory()) {
			out.push(...listFilesRecursive(abs, rel));
		} else if (entry.isFile()) {
			out.push(rel);
		}
	}
	return out;
}

/**
 * @param {string} root
 * @returns {{ ok: boolean, findings: string[] }}
 */
export function checkProseRules(root) {
	const findings = [];
	const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
	const docs = [
		"README.md",
		"CONTRIBUTING.md",
		"AGENTS.md",
		"CLAUDE.md",
		"docs/ARCHITECTURE.md",
		"docs/goals.md",
		"docs/agent-setup.md",
		"docs/hsts-cloudflare.md",
		"docs/slides-authoring.md",
		"docs/slides-pdf.md",
	].filter((path) => {
		try {
			return statSync(join(root, path)).isFile();
		} catch {
			return false;
		}
	});

	const docFiles = docs.map((path) => ({
		path,
		text: readFileSync(join(root, path), "utf8"),
	}));

	for (const { file, script } of findUnknownPnpmScripts(
		docFiles,
		pkg.scripts ?? {},
	)) {
		findings.push(
			`${file}: 存在しない pnpm スクリプト \`${script}\` を案内している`,
		);
	}

	const readme = docFiles.find((file) => file.path === "README.md");
	if (readme) {
		for (const id of findReadmeAudienceViolations(readme.text)) {
			findings.push(
				`README.md: 外部読者向けの範囲外（${id}）。Linear・デプロイ変数・エージェント手順は書かない`,
			);
		}
	}

	for (const file of docFiles) {
		if (
			(file.path === "README.md" || file.path === "CONTRIBUTING.md") &&
			invitesGithubIssues(file.text)
		) {
			findings.push(
				`${file.path}: GitHub Issues での起票を案内している（Issue 管理は Linear）`,
			);
		}
	}

	const tracked = listFilesRecursive(root);
	for (const path of findAdrDocuments(tracked)) {
		findings.push(`${path}: ADR 本文を git に置いている（正は Linear）`);
	}

	let topNames = [];
	try {
		topNames = readdirSync(root);
	} catch {
		topNames = [];
	}
	for (const name of findGraphiteArtifacts(topNames)) {
		findings.push(`${name}: Graphite 成果物がある（\`gt\` は使わない）`);
	}

	const mdDocs = docs.filter((path) => path.endsWith(".md"));
	for (const { file, href } of findBrokenMdLinks(root, mdDocs, (abs) => {
		try {
			return statSync(abs).isFile() || statSync(abs).isDirectory();
		} catch {
			return false;
		}
	})) {
		findings.push(`${file}: 相対リンク \`${href}\` が解決できない`);
	}

	return { ok: findings.length === 0, findings };
}
