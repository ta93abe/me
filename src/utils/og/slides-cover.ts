import { SITE } from "../../config/site";
import { wordmarkImage } from "../wordmark";
import {
	measureOgTitleUnits,
	OG_PADDING,
	OG_WIDTH,
	wrapOgTitle,
	type OgCardNode,
} from "./card";

const DEFAULT_OG_HOSTNAME = new URL(SITE.url).hostname;
const SLIDES_COVER_TITLE_MAX_WIDTH = OG_WIDTH - OG_PADDING * 2 - 24;

/** Dark deck cover tokens (`src/slides/design-system/tokens.css`). */
export const SLIDES_COVER_OG_COLORS = {
	bg: "#0e0b14",
	ink: "#f4f0ff",
	inkDim: "#b4a8c9",
	accent: "#a78bfa",
	accentDeep: "#7c3aed",
} as const;

export interface SlidesCoverOgOptions {
	title: string;
	/** 日付ラベル or リテラル「Slides」 */
	sublabel: string;
	event?: string;
	siteName?: string;
	hostname?: string;
}

export function slidesCoverTitleFontSize(title: string): number {
	const units = measureOgTitleUnits(title.replace(/\s+/g, " ").trim());
	if (units > 36) {
		return 56;
	}
	if (units > 20) {
		return 68;
	}
	return 80;
}

export function buildSlidesCoverOgElement(
	options: SlidesCoverOgOptions,
): OgCardNode {
	const {
		title,
		sublabel,
		event,
		siteName = SITE.name,
		hostname = DEFAULT_OG_HOSTNAME,
	} = options;

	const colors = SLIDES_COVER_OG_COLORS;
	const wordmark = wordmarkImage(colors.ink, 22);
	const fontSize = slidesCoverTitleFontSize(title);
	const displayTitle = wrapOgTitle(
		title,
		fontSize,
		SLIDES_COVER_TITLE_MAX_WIDTH,
	).join("\n");

	const metaChildren: OgCardNode[] = [];
	if (event) {
		metaChildren.push({
			type: "div",
			props: {
				style: {
					fontSize: "22px",
					fontWeight: "600",
					color: colors.accent,
					letterSpacing: "0.04em",
					lineHeight: 1.4,
				},
				children: event,
			},
		});
	}

	metaChildren.push({
		type: "div",
		props: {
			style: {
				display: "flex",
				flexWrap: "wrap",
				alignItems: "center",
				gap: "8px",
				fontSize: "20px",
				fontWeight: "500",
				color: colors.inkDim,
				letterSpacing: "0.04em",
				lineHeight: 1.5,
			},
			children: [
				{
					type: "span",
					props: {
						style: { color: colors.inkDim },
						children: sublabel,
					},
				},
				{
					type: "span",
					props: {
						style: { opacity: 0.55 },
						children: "·",
					},
				},
				{
					type: "span",
					props: {
						style: { color: colors.inkDim },
						children: siteName,
					},
				},
			],
		},
	});

	return {
		type: "div",
		props: {
			style: {
				width: "100%",
				height: "100%",
				// padding を高さに含める。content-box だと 630px を超えてタイトル下端とホスト名が切れる（TA-2761）
				boxSizing: "border-box",
				display: "flex",
				flexDirection: "column",
				justifyContent: "space-between",
				padding: `${OG_PADDING}px`,
				paddingLeft: `${OG_PADDING + 20}px`,
				backgroundColor: colors.bg,
				backgroundImage: [
					`radial-gradient(1152px 504px at 96% -12%, rgba(167, 139, 250, 0.34), transparent 56%)`,
					`radial-gradient(768px 378px at -8% 108%, rgba(124, 58, 237, 0.22), transparent 52%)`,
				].join(", "),
				fontFamily: "Shippori Mincho JP, Shippori Mincho Latin",
				position: "relative",
			},
			children: [
				{
					type: "div",
					props: {
						style: {
							position: "absolute",
							left: 0,
							top: 0,
							bottom: 0,
							width: "9px",
							background: colors.accent,
						},
					},
				},
				{
					type: "div",
					props: {
						style: {
							display: "flex",
							flexDirection: "column",
							gap: "12px",
							maxWidth: "100%",
						},
						children: metaChildren,
					},
				},
				{
					type: "div",
					props: {
						style: {
							display: "flex",
							flexDirection: "column",
							justifyContent: "flex-end",
							flex: 1,
							gap: "20px",
							minHeight: 0,
							paddingBottom: "8px",
						},
						children: [
							{
								type: "div",
								props: {
									style: {
										fontSize: `${fontSize}px`,
										fontWeight: "700",
										color: colors.ink,
										lineHeight: 1.22,
										letterSpacing: "0.05em",
										width: `${OG_WIDTH - OG_PADDING * 2 - 24}px`,
										whiteSpace: "pre-wrap",
										wordBreak: "break-word",
									},
									children: displayTitle,
								},
							},
						],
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
						},
						children: [
							{
								type: "img",
								props: {
									src: wordmark.src,
									width: wordmark.width,
									height: wordmark.height,
								},
							},
							{
								type: "div",
								props: {
									style: {
										fontSize: "18px",
										color: colors.accent,
										fontWeight: "600",
										letterSpacing: "0.02em",
									},
									children: hostname,
								},
							},
						],
					},
				},
			],
		},
	};
}
