import { SITE } from "../../config/site";
import { wordmarkImage } from "../wordmark";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;
export const OG_PADDING = 76;
export const OG_FRAME_INSET = 32;
export const OG_TITLE_MAX_LINES = 3;

export type OgImageType = "blog" | "works" | "slides" | "default";

/** トップページ（global.css `body[data-theme="home"]`）と同じ生成りの書籍用紙パレット */
const BOOK_PAPER = {
	paper: "#f5f1e8",
	rule: "#d8d0c2",
	ink: "#24211c",
	inkSoft: "#544e45",
	inkMuted: "#665f55",
	accent: "#6b4358",
} as const;

export const OG_COLOR_SCHEMES = {
	blog: BOOK_PAPER,
	works: BOOK_PAPER,
	slides: BOOK_PAPER,
	default: BOOK_PAPER,
} as const satisfies Record<OgImageType, typeof BOOK_PAPER>;

export interface OgCardNode {
	type: string;
	props: {
		style?: Record<string, unknown>;
		children?: string | OgCardNode | OgCardNode[];
		[prop: string]: unknown;
	};
}

export type OgCardLayout = "card" | "slides-cover";

export interface OgCardOptions {
	title: string;
	/** 表紙（default）などでタイトル下に添える短い紹介文 */
	description?: string;
	subtitle?: string;
	type?: OgImageType;
	siteName?: string;
	hostname?: string;
	layout?: OgCardLayout;
	/** Cover-style slides OG: accent meta line (e.g. event name). */
	event?: string;
}

export function isWideOgChar(char: string): boolean {
	const code = char.codePointAt(0) ?? 0;
	return code > 0xff;
}

export function charOgUnit(char: string): number {
	return isWideOgChar(char) ? 1 : 0.55;
}

export function measureOgTitleUnits(title: string): number {
	let units = 0;
	for (const char of title) {
		units += charOgUnit(char);
	}
	return units;
}

export function ogTitleFontSize(title: string): number {
	const units = measureOgTitleUnits(title.replace(/\s+/g, " ").trim());
	if (units > 34) {
		return 44;
	}
	if (units > 20) {
		return 52;
	}
	return 62;
}

export function ellipsizeOgLine(line: string, maxUnits: number): string {
	const ellipsis = "…";
	const budget = maxUnits - charOgUnit(ellipsis);
	let units = 0;
	let out = "";
	for (const char of line) {
		const next = charOgUnit(char);
		if (units + next > budget) {
			break;
		}
		out += char;
		units += next;
	}
	return `${out.trimEnd()}${ellipsis}`;
}

const DEFAULT_OG_HOSTNAME = new URL(SITE.url).hostname;
const OG_INNER_WIDTH = OG_WIDTH - OG_FRAME_INSET * 2 - OG_PADDING * 2;

export function wrapOgTitle(
	title: string,
	fontSize?: number,
	maxWidth: number = OG_INNER_WIDTH,
): string[] {
	const normalized = title.replace(/\s+/g, " ").trim();
	if (normalized.length === 0) {
		return [""];
	}

	const size = fontSize ?? ogTitleFontSize(normalized);
	const maxUnits = maxWidth / size;
	const chars = [...normalized];
	const lines: string[] = [];
	let line = "";
	let units = 0;
	let index = 0;

	while (index < chars.length) {
		const char = chars[index];
		if (char === undefined) {
			break;
		}
		const charUnits = charOgUnit(char);

		if (line.length === 0 && char === " ") {
			index += 1;
			continue;
		}

		if (units + charUnits <= maxUnits) {
			line += char;
			units += charUnits;
			index += 1;
			continue;
		}

		if (lines.length === OG_TITLE_MAX_LINES - 1) {
			lines.push(ellipsizeOgLine(line.length > 0 ? line : char, maxUnits));
			return lines;
		}

		const space = line.lastIndexOf(" ");
		if (char !== " " && space > 0) {
			lines.push(line.slice(0, space));
			line = line.slice(space + 1);
			units = measureOgTitleUnits(line);
			continue;
		}

		if (line.length === 0) {
			lines.push(ellipsizeOgLine(char, maxUnits));
			index += 1;
			continue;
		}

		lines.push(line);
		line = "";
		units = 0;
	}

	if (line.length > 0) {
		lines.push(line);
	}

	return lines.length > 0 ? lines : [normalized];
}

export function buildOgCardElement(options: OgCardOptions): OgCardNode {
	const {
		title,
		description,
		subtitle = SITE.author,
		type = "default",
		siteName = SITE.name,
		hostname = DEFAULT_OG_HOSTNAME,
	} = options;

	const colors = OG_COLOR_SCHEMES[type];
	const isCover = Boolean(description);
	const fontSize = isCover ? 74 : ogTitleFontSize(title);
	const displayTitle = wrapOgTitle(title, fontSize, OG_INNER_WIDTH).join("\n");
	const showSectionMark =
		!isCover && subtitle && subtitle !== siteName && subtitle !== SITE.handle;

	const centerChildren: OgCardNode[] = [
		{
			type: "div",
			props: {
				style: {
					fontSize: `${fontSize}px`,
					fontWeight: "400",
					color: colors.ink,
					lineHeight: isCover ? 1.18 : 1.44,
					letterSpacing: isCover ? "0.04em" : "0.02em",
					width: `${OG_INNER_WIDTH}px`,
					whiteSpace: "pre-wrap",
					wordBreak: "break-word",
				},
				children: displayTitle,
			},
		},
	];

	if (description) {
		centerChildren.push({
			type: "div",
			props: {
				style: {
					fontSize: "24px",
					fontWeight: "400",
					color: colors.inkSoft,
					lineHeight: 1.85,
					letterSpacing: "0.03em",
					maxWidth: `${OG_INNER_WIDTH - 40}px`,
				},
				children: description,
			},
		});
	}

	const wordmark = wordmarkImage(colors.ink, 22);
	const topChildren: OgCardNode[] = [
		{
			type: "img",
			props: {
				src: wordmark.src,
				width: wordmark.width,
				height: wordmark.height,
			},
		},
	];

	if (showSectionMark) {
		topChildren.push({
			type: "div",
			props: {
				style: {
					fontSize: "19px",
					fontWeight: "400",
					letterSpacing: "0.1em",
					color: colors.accent,
				},
				children: subtitle,
			},
		});
	}

	return {
		type: "div",
		props: {
			style: {
				width: `${OG_WIDTH}px`,
				height: `${OG_HEIGHT}px`,
				display: "flex",
				padding: `${OG_FRAME_INSET}px`,
				backgroundColor: colors.paper,
				fontFamily: "Shippori Mincho JP, Shippori Mincho Latin",
				boxSizing: "border-box",
			},
			children: [
				{
					type: "div",
					props: {
						style: {
							width: `${OG_WIDTH - OG_FRAME_INSET * 2}px`,
							height: `${OG_HEIGHT - OG_FRAME_INSET * 2}px`,
							display: "flex",
							flexDirection: "column",
							justifyContent: "space-between",
							padding: `48px ${OG_PADDING}px 42px`,
							border: `1px solid ${colors.rule}`,
							boxSizing: "border-box",
						},
						children: [
							{
								type: "div",
								props: {
									style: {
										display: "flex",
										alignItems: "center",
										justifyContent: "space-between",
										width: "100%",
									},
									children: topChildren,
								},
							},
							{
								type: "div",
								props: {
									style: {
										display: "flex",
										flexDirection: "column",
										justifyContent: "center",
										gap: "24px",
										flex: 1,
										width: "100%",
									},
									children: centerChildren,
								},
							},
							{
								type: "div",
								props: {
									style: {
										display: "flex",
										justifyContent: "space-between",
										alignItems: "center",
										width: "100%",
										paddingTop: "22px",
										borderTop: `1px solid ${colors.rule}`,
									},
									children: [
										{
											type: "div",
											props: {
												style: {
													fontSize: "20px",
													fontWeight: "400",
													letterSpacing: "0.06em",
													color: colors.inkMuted,
												},
												children: siteName,
											},
										},
										{
											type: "div",
											props: {
												style: {
													fontSize: "19px",
													fontWeight: "400",
													letterSpacing: "0.08em",
													color: colors.accent,
												},
												children: hostname,
											},
										},
									],
								},
							},
						],
					},
				},
			],
		},
	};
}
