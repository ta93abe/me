import { SITE } from "@/config/site";
import type { FeaturedWork, SiteLink } from "@/lib/content/site-data";
import { type GadgetRating, isGadgetRating } from "@/lib/gadgets/gadgets";
import { talkThumbnailUrl, talkYoutubeUrl, type Talk } from "@/lib/talks/talks";
import {
	articleBodyText,
	countWords,
	extractShortListItems,
	markdownToPlainText,
} from "@/utils/article-text";
import { withTrailingSlash } from "@/utils/canonical";
import {
	blogCollectionDescription,
	slidesCollectionDescription,
} from "@/utils/collection-description";
import { toDatetimeAttr } from "@/utils/date";
import { ogSectionPath } from "@/utils/og/sections";

export {
	BLOG_COLLECTION_DESCRIPTION,
	BLOG_COLLECTION_LEAD,
	CONTACT_LEAD,
	SLIDES_COLLECTION_DESCRIPTION,
	SLIDES_COLLECTION_LEAD,
	TALKS_COLLECTION_LEAD,
	WORKS_COLLECTION_LEAD,
	blogCollectionDescription,
	contactPageDescription,
	slidesCollectionDescription,
	talksCollectionDescription,
	worksCollectionDescription,
} from "@/utils/collection-description";

/** JSON-LD ノード参照。同一 Person は `@id` で一度だけ定義する。 */
interface IdRef {
	"@id": string;
}

interface PersonFields {
	"@type": "Person";
	/** サイト横断の Person ノード。フラグメントは About の URL 上。 */
	"@id": string;
	name: string;
	url: string;
	jobTitle: string;
	description: string;
	sameAs: string[];
	image: string;
}

interface WebSiteSchema {
	"@context": "https://schema.org";
	"@type": "WebSite";
	name: string;
	url: string;
	description: string;
	author: IdRef;
	inLanguage: string;
	potentialAction?: {
		"@type": "SearchAction";
		target: {
			"@type": "EntryPoint";
			urlTemplate: string;
		};
		"query-input": string;
	};
}

interface WebSiteSchemaOptions {
	/**
	 * サイト内検索が実在する場合のみ true。
	 * 既定は false（幽霊 SearchAction を出さない）。
	 */
	includeSearchAction?: boolean;
	/** SearchAction の URL テンプレート（includeSearchAction 時） */
	searchUrlTemplate?: string;
}

/**
 * Generate WebSite JSON-LD schema
 * @param siteUrl - Base URL for the site
 * @param options - Optional configuration
 */
export const generateWebSiteSchema = (
	siteUrl: string,
	options: WebSiteSchemaOptions = {},
): WebSiteSchema => {
	const origin = originBase(siteUrl);
	const {
		includeSearchAction = false,
		searchUrlTemplate = `${origin}/search?q={search_term_string}`,
	} = options;

	const schema: WebSiteSchema = {
		"@context": "https://schema.org",
		"@type": "WebSite",
		name: SITE.name,
		url: `${origin}/`,
		description: SITE.description,
		author: personRef(siteUrl),
		inLanguage: SITE.lang,
	};

	if (includeSearchAction) {
		schema.potentialAction = {
			"@type": "SearchAction",
			target: {
				"@type": "EntryPoint",
				urlTemplate: searchUrlTemplate,
			},
			"query-input": "required name=search_term_string",
		};
	}

	return schema;
};

interface PersonSchema extends PersonFields {
	"@context": "https://schema.org";
}

function originBase(siteUrl: string): string {
	return siteUrl.replace(/\/+$/, "");
}

/** Person の正規 `@id`。`https://ta93abe.com/about/#person`。 */
function personId(siteUrl: string): string {
	return `${originBase(siteUrl)}${SITE.authorPath}#person`;
}

function personRef(siteUrl: string): IdRef {
	return { "@id": personId(siteUrl) };
}

/** `sameAs` は Links の URL（`profileUrls(await getLinks())`）。 */
function personFields(
	siteUrl: string,
	sameAs: readonly string[],
): PersonFields {
	const origin = originBase(siteUrl);
	return {
		"@type": "Person",
		"@id": personId(siteUrl),
		name: SITE.author,
		url: `${origin}${SITE.authorPath}`,
		jobTitle: "Software Engineer",
		description: SITE.tagline,
		sameAs: [...sameAs],
		image: `${origin}${ogSectionPath("about")}`,
	};
}

export const generatePersonSchema = (
	siteUrl: string,
	sameAs: readonly string[],
): PersonSchema => ({
	"@context": "https://schema.org",
	...personFields(siteUrl, sameAs),
});

export type SlideDeckListItem = {
	slug: string;
	title: string;
	description: string;
	date: string;
};

interface CollectionPageSchema {
	"@context": "https://schema.org";
	"@type": "CollectionPage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
	hasPart: Array<{
		"@type": "PresentationDigitalDocument";
		name: string;
		description: string;
		url: string;
		datePublished: string;
	}>;
}

interface SlideDeckSchema {
	"@context": "https://schema.org";
	"@type": "PresentationDigitalDocument";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	datePublished: string;
	author: PersonFields;
	image: string;
	isPartOf: {
		"@type": "CollectionPage";
		name: string;
		url: string;
	};
	encoding: {
		"@type": "MediaObject";
		encodingFormat: "application/pdf";
		contentUrl: string;
	};
}

export const generateSlidesCollectionSchema = (
	siteUrl: string,
	decks: readonly SlideDeckListItem[],
	description: string = slidesCollectionDescription(
		decks.map((deck) => deck.title),
	),
): CollectionPageSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: "Slides",
		description,
		url: `${origin}/slides/`,
		inLanguage: SITE.lang,
		isPartOf: {
			"@type": "WebSite",
			name: SITE.name,
			url: origin,
		},
		hasPart: decks.map((deck) => ({
			"@type": "PresentationDigitalDocument",
			name: deck.title,
			description: deck.description,
			url: `${origin}/slides/${deck.slug}/`,
			datePublished: deck.date,
		})),
	};
};

export const generateSlideDeckSchema = (
	siteUrl: string,
	deck: SlideDeckListItem,
	sameAs: readonly string[],
): SlideDeckSchema => {
	const origin = originBase(siteUrl);
	const url = `${origin}/slides/${deck.slug}/`;
	return {
		"@context": "https://schema.org",
		"@type": "PresentationDigitalDocument",
		name: deck.title,
		description: deck.description,
		url,
		inLanguage: SITE.lang,
		datePublished: deck.date,
		author: personFields(siteUrl, sameAs),
		image: `${origin}/og/slides/${deck.slug}.png`,
		isPartOf: {
			"@type": "CollectionPage",
			name: "Slides",
			url: `${origin}/slides/`,
		},
		encoding: {
			"@type": "MediaObject",
			encodingFormat: "application/pdf",
			contentUrl: `${origin}/slides/${deck.slug}.pdf`,
		},
	};
};

interface ProfilePageSchema {
	"@context": "https://schema.org";
	"@type": "ProfilePage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	mainEntity: PersonFields;
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
}

interface ContactPageSchema {
	"@context": "https://schema.org";
	"@type": "ContactPage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	mainEntity: PersonFields;
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
}

interface BreadcrumbListSchema {
	"@context": "https://schema.org";
	"@type": "BreadcrumbList";
	itemListElement: Array<{
		"@type": "ListItem";
		position: number;
		name: string;
		item: string;
	}>;
}

interface WorksCollectionSchema {
	"@context": "https://schema.org";
	"@type": "CollectionPage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
	hasPart: Array<{
		"@type": "SoftwareSourceCode";
		name: string;
		description: string;
		url: string;
		codeRepository: string;
	}>;
}

interface LinksCollectionSchema {
	"@context": "https://schema.org";
	"@type": "CollectionPage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
	hasPart: Array<{
		"@type": "WebPage";
		name: string;
		url: string;
	}>;
}

interface ToolsCollectionSchema {
	"@context": "https://schema.org";
	"@type": "CollectionPage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
	hasPart: Array<{
		"@type": "SoftwareApplication";
		name: string;
		description: string;
		url: string;
	}>;
}

export type BlogCollectionItem = {
	slug: string;
	title: string;
	excerpt: string;
	date: Date | string;
};

interface BlogCollectionSchema {
	"@context": "https://schema.org";
	"@type": "CollectionPage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
	hasPart: Array<{
		"@type": "BlogPosting";
		headline: string;
		description: string;
		url: string;
		datePublished: string;
	}>;
}

interface BlogPostingNode {
	"@type": "BlogPosting";
	headline: string;
	description: string;
	url: string;
	inLanguage: string;
	datePublished: string;
	dateModified: string;
	author: IdRef;
	publisher: IdRef;
	image: string;
	mainEntityOfPage: {
		"@type": "WebPage";
		"@id": string;
	};
	isPartOf: {
		"@type": "Blog";
		name: string;
		url: string;
	};
	keywords?: string;
	wordCount?: number;
	articleBody?: string;
}

interface BlogPostingGraphSchema {
	"@context": "https://schema.org";
	"@graph": [PersonFields, BlogPostingNode];
}

interface ArticleItemListSchema {
	"@context": "https://schema.org";
	"@type": "ItemList";
	itemListElement: Array<{
		"@type": "ListItem";
		position: number;
		name: string;
	}>;
}

function websitePart(origin: string) {
	return {
		"@type": "WebSite" as const,
		name: SITE.name,
		url: origin,
	};
}

function toIsoDate(value: Date | string): string {
	if (typeof value === "string") {
		const parsed = new Date(value);
		if (Number.isNaN(parsed.getTime())) {
			return value;
		}
		return toDatetimeAttr(parsed);
	}
	return toDatetimeAttr(value);
}

export const ABOUT_DESCRIPTION = SITE.tagline;
export const LINKS_COLLECTION_DESCRIPTION =
	"いま更新している場所。GitHub、Zenn、X、LinkedIn、Speaker Deck、connpass、Substack。";
export const TOOLS_COLLECTION_DESCRIPTION =
	"Nix + Home Manager で管理している開発環境。毎日使っているツールと、そうしている理由。";
export const GADGETS_COLLECTION_DESCRIPTION =
	"毎日触っている物。ソフトウェアは Tools に置き、ここでは物だけを置く。";

export const generateProfilePageSchema = (
	siteUrl: string,
	sameAs: readonly string[],
	description: string = ABOUT_DESCRIPTION,
): ProfilePageSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "ProfilePage",
		name: "About",
		description,
		url: `${origin}${SITE.authorPath}`,
		inLanguage: SITE.lang,
		mainEntity: personFields(siteUrl, sameAs),
		isPartOf: websitePart(origin),
	};
};

export const generateContactPageSchema = (
	siteUrl: string,
	sameAs: readonly string[],
	description: string,
): ContactPageSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "ContactPage",
		name: "Contact",
		description,
		url: `${origin}/contact/`,
		inLanguage: SITE.lang,
		mainEntity: personFields(siteUrl, sameAs),
		isPartOf: websitePart(origin),
	};
};

export const generateBreadcrumbSchema = (
	siteUrl: string,
	crumbs: readonly { name: string; path: string }[],
): BreadcrumbListSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		itemListElement: [
			{
				"@type": "ListItem",
				position: 1,
				name: "Home",
				item: `${origin}/`,
			},
			...crumbs.map((crumb, index) => ({
				"@type": "ListItem" as const,
				position: index + 2,
				name: crumb.name,
				item: `${origin}${withTrailingSlash(crumb.path)}`,
			})),
		],
	};
};

export const generateWorksCollectionSchema = (
	siteUrl: string,
	works: readonly FeaturedWork[],
	description: string,
): WorksCollectionSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: "Works",
		description,
		url: `${origin}/works/`,
		inLanguage: SITE.lang,
		isPartOf: websitePart(origin),
		hasPart: works.map((work) => {
			const url = new URL(work.href, `${origin}/`).href;
			return {
				"@type": "SoftwareSourceCode",
				name: work.title,
				description: work.excerpt,
				url,
				codeRepository: url,
			};
		}),
	};
};

interface TalksCollectionSchema {
	"@context": "https://schema.org";
	"@type": "CollectionPage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
	hasPart: Array<{
		"@type": "Event";
		name: string;
		description: string;
		startDate: string;
		url: string;
		eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode";
		eventStatus: "https://schema.org/EventScheduled";
		location: {
			"@type": "VirtualLocation";
			url: string;
		};
		performer: PersonFields;
		superEvent: {
			"@type": "Event";
			name: string;
		};
		recordedIn: {
			"@type": "VideoObject";
			name: string;
			url: string;
			contentUrl: string;
			thumbnailUrl: string;
			uploadDate: string;
		};
	}>;
}

export const generateTalksCollectionSchema = (
	siteUrl: string,
	talks: readonly Talk[],
	sameAs: readonly string[],
	description: string,
): TalksCollectionSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: "Talks",
		description,
		url: `${origin}/talks/`,
		inLanguage: SITE.lang,
		isPartOf: websitePart(origin),
		hasPart: talks.map((talk) => {
			const youtubeUrl = talkYoutubeUrl(talk);
			return {
				"@type": "Event" as const,
				name: talk.title,
				description: talk.excerpt,
				startDate: talk.date,
				url: youtubeUrl,
				eventAttendanceMode:
					"https://schema.org/OnlineEventAttendanceMode" as const,
				eventStatus: "https://schema.org/EventScheduled" as const,
				location: {
					"@type": "VirtualLocation" as const,
					url: youtubeUrl,
				},
				performer: personFields(siteUrl, sameAs),
				superEvent: {
					"@type": "Event" as const,
					name: talk.event,
				},
				recordedIn: {
					"@type": "VideoObject" as const,
					name: talk.title,
					url: youtubeUrl,
					contentUrl: youtubeUrl,
					thumbnailUrl: talkThumbnailUrl(talk),
					uploadDate: talk.date,
				},
			};
		}),
	};
};

export const generateLinksCollectionSchema = (
	siteUrl: string,
	links: readonly SiteLink[],
	description: string = LINKS_COLLECTION_DESCRIPTION,
): LinksCollectionSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: "Links",
		description,
		url: `${origin}/links/`,
		inLanguage: SITE.lang,
		isPartOf: websitePart(origin),
		hasPart: links.map((link) => ({
			"@type": "WebPage",
			name: link.name,
			url: link.url,
		})),
	};
};

export type ToolSchemaItem = {
	name: string;
	description: string;
	url: string;
};

export const generateToolsCollectionSchema = (
	siteUrl: string,
	tools: readonly ToolSchemaItem[],
	description: string = TOOLS_COLLECTION_DESCRIPTION,
): ToolsCollectionSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: "Tools",
		description,
		url: `${origin}/tools/`,
		inLanguage: SITE.lang,
		isPartOf: websitePart(origin),
		hasPart: tools.map((tool) => ({
			"@type": "SoftwareApplication",
			name: tool.name,
			description: tool.description,
			url: tool.url,
		})),
	};
};

export const generateBlogCollectionSchema = (
	siteUrl: string,
	posts: readonly BlogCollectionItem[],
	description: string = blogCollectionDescription(
		posts.map((post) => post.title),
	),
): BlogCollectionSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: "Blog",
		description,
		url: `${origin}/blog/`,
		inLanguage: SITE.lang,
		isPartOf: websitePart(origin),
		hasPart: posts.map((post) => ({
			"@type": "BlogPosting",
			headline: post.title,
			description: post.excerpt,
			url: `${origin}/blog/${post.slug}/`,
			datePublished: toIsoDate(post.date),
		})),
	};
};

export type GadgetSchemaItem = {
	slug: string;
	name: string;
	description: string;
	image: string;
	brand: string;
	rating?: GadgetRating;
	pros?: readonly string[];
	cons?: readonly string[];
};

export type ReviewedGadgetSchemaItem = GadgetSchemaItem & {
	rating: GadgetRating;
};

interface NoteListSchema {
	"@type": "ItemList";
	itemListElement: Array<{
		"@type": "ListItem";
		position: number;
		name: string;
	}>;
}

interface ProductReviewSchema {
	"@type": "Review";
	author: {
		"@type": "Person";
		name: string;
		url: string;
	};
	reviewRating: {
		"@type": "Rating";
		ratingValue: GadgetRating;
		bestRating: 5;
		worstRating: 1;
	};
	positiveNotes?: NoteListSchema;
	negativeNotes?: NoteListSchema;
}

interface ProductSchema {
	"@context": "https://schema.org";
	"@type": "Product";
	name: string;
	description: string;
	image: string;
	url: string;
	brand: {
		"@type": "Brand";
		name: string;
	};
	review: ProductReviewSchema;
}

interface GadgetItemPageSchema {
	"@context": "https://schema.org";
	"@type": "ItemPage";
	name: string;
	description: string;
	url: string;
	inLanguage: string;
	about: {
		"@type": "Thing";
		name: string;
		image: string;
		url: string;
	};
	isPartOf: {
		"@type": "WebSite";
		name: string;
		url: string;
	};
}

interface GadgetsItemListSchema {
	"@context": "https://schema.org";
	"@type": "ItemList";
	name: string;
	description: string;
	url: string;
	itemListElement: Array<{
		"@type": "ListItem";
		position: number;
		name: string;
		url: string;
	}>;
}

function gadgetPageUrl(origin: string, slug: string): string {
	return `${origin}/gadgets/${slug}/`;
}

function gadgetNoteList(
	items: readonly string[] | undefined,
): NoteListSchema | undefined {
	if (!items || items.length === 0) {
		return undefined;
	}
	return {
		"@type": "ItemList",
		itemListElement: items.map((name, index) => ({
			"@type": "ListItem" as const,
			position: index + 1,
			name,
		})),
	};
}

export const generateGadgetItemPageSchema = (
	siteUrl: string,
	gadget: GadgetSchemaItem,
): GadgetItemPageSchema => {
	const origin = originBase(siteUrl);
	const url = gadgetPageUrl(origin, gadget.slug);
	return {
		"@context": "https://schema.org",
		"@type": "ItemPage",
		name: gadget.name,
		description: gadget.description,
		url,
		inLanguage: SITE.lang,
		about: {
			"@type": "Thing",
			name: gadget.name,
			image: gadget.image,
			url,
		},
		isPartOf: websitePart(origin),
	};
};

export const generateGadgetProductSchema = (
	siteUrl: string,
	gadget: ReviewedGadgetSchemaItem,
): ProductSchema => {
	const origin = originBase(siteUrl);
	const url = gadgetPageUrl(origin, gadget.slug);
	const review: ProductReviewSchema = {
		"@type": "Review",
		author: {
			"@type": "Person",
			name: SITE.author,
			url: `${origin}${SITE.authorPath}`,
		},
		reviewRating: {
			"@type": "Rating",
			ratingValue: gadget.rating,
			bestRating: 5,
			worstRating: 1,
		},
	};
	const positiveNotes = gadgetNoteList(gadget.pros);
	const negativeNotes = gadgetNoteList(gadget.cons);
	if (positiveNotes) {
		review.positiveNotes = positiveNotes;
	}
	if (negativeNotes) {
		review.negativeNotes = negativeNotes;
	}
	return {
		"@context": "https://schema.org",
		"@type": "Product",
		name: gadget.name,
		description: gadget.description,
		image: gadget.image,
		url,
		brand: {
			"@type": "Brand",
			name: gadget.brand,
		},
		review,
	};
};

export const generateGadgetDetailSchema = (
	siteUrl: string,
	gadget: GadgetSchemaItem,
): ProductSchema | GadgetItemPageSchema => {
	if (isGadgetRating(gadget.rating)) {
		return generateGadgetProductSchema(siteUrl, {
			...gadget,
			rating: gadget.rating,
		});
	}
	return generateGadgetItemPageSchema(siteUrl, gadget);
};

export const generateGadgetsItemListSchema = (
	siteUrl: string,
	gadgets: readonly { slug: string; name: string }[],
	description: string = GADGETS_COLLECTION_DESCRIPTION,
): GadgetsItemListSchema => {
	const origin = originBase(siteUrl);
	return {
		"@context": "https://schema.org",
		"@type": "ItemList",
		name: `Gadgets | ${SITE.name}`,
		description,
		url: `${origin}/gadgets/`,
		itemListElement: gadgets.map((gadget, index) => ({
			"@type": "ListItem",
			position: index + 1,
			name: gadget.name,
			url: `${origin}/gadgets/${gadget.slug}/`,
		})),
	};
};

export const generateBlogPostingSchema = (
	siteUrl: string,
	post: BlogCollectionItem & {
		image: string;
		updatedDate?: Date | string;
		tags?: readonly string[];
		body?: string;
	},
	sameAs: readonly string[],
): BlogPostingGraphSchema => {
	const origin = originBase(siteUrl);
	const url = `${origin}/blog/${post.slug}/`;
	const datePublished = toIsoDate(post.date);
	const posting: BlogPostingNode = {
		"@type": "BlogPosting",
		headline: post.title,
		description: post.excerpt,
		url,
		inLanguage: SITE.lang,
		datePublished,
		dateModified: post.updatedDate
			? toIsoDate(post.updatedDate)
			: datePublished,
		author: personRef(siteUrl),
		publisher: personRef(siteUrl),
		image: post.image,
		mainEntityOfPage: {
			"@type": "WebPage",
			"@id": url,
		},
		isPartOf: {
			"@type": "Blog",
			name: "Blog",
			url: `${origin}/blog/`,
		},
	};
	if (post.tags && post.tags.length > 0) {
		posting.keywords = post.tags.join(", ");
	}
	if (post.body) {
		const plain = markdownToPlainText(post.body);
		const wordCount = countWords(plain);
		if (wordCount > 0) {
			posting.wordCount = wordCount;
		}
		if (plain) {
			posting.articleBody = articleBodyText(plain, url);
		}
	}
	return {
		"@context": "https://schema.org",
		"@graph": [personFields(siteUrl, sameAs), posting],
	};
};

export const generateArticleItemListSchema = (
	markdown: string,
): ArticleItemListSchema | undefined => {
	const names = extractShortListItems(markdown);
	if (names.length === 0) {
		return undefined;
	}
	return {
		"@context": "https://schema.org",
		"@type": "ItemList",
		itemListElement: names.map((name, index) => ({
			"@type": "ListItem" as const,
			position: index + 1,
			name,
		})),
	};
};

/**
 * Safely stringify JSON-LD for embedding in HTML
 * Escapes < characters to prevent script injection
 */
export const stringifySchema = (schema: object): string => {
	return JSON.stringify(schema).replace(/</g, "\\u003c");
};
