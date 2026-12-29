import { SITE_HOST, SITE_TITLE, SITE_URL } from "../site-constants.ts";

export const HOST_DID = `did:web:${SITE_HOST}`;
export const DID_WEB_PATH = "/.well-known/did.json";

export type AiCatalogEntry = {
	identifier: string;
	displayName: string;
	type: string;
	url: string;
	description: string;
	tags: string[];
	capabilities: string[];
	representativeQueries: string[];
};

export type AiCatalogManifest = {
	specVersion: "1.0";
	host: {
		displayName: string;
		identifier: string;
		documentationUrl: string;
	};
	entries: AiCatalogEntry[];
};

export function didWebDocument() {
	return {
		"@context": ["https://www.w3.org/ns/did/v1"],
		id: HOST_DID,
		alsoKnownAs: [`${SITE_URL}/`],
		controller: HOST_DID,
	};
}

export function aiCatalog(): AiCatalogManifest {
	return {
		specVersion: "1.0",
		host: {
			displayName: SITE_TITLE,
			identifier: HOST_DID,
			documentationUrl: `${SITE_URL}/llms.txt`,
		},
		entries: [
			{
				identifier: `urn:air:${SITE_HOST}:mcp:site`,
				displayName: `${SITE_HOST} MCP server`,
				type: "application/mcp-server-card+json",
				url: `${SITE_URL}/.well-known/mcp/server-card.json`,
				description:
					"Read-only MCP server that returns a concise overview of the public ta93abe.com portfolio.",
				tags: ["mcp", "portfolio", "discovery"],
				capabilities: ["get_site_overview"],
				representativeQueries: [
					"MCP でサイト概要を取る",
					"MCP の入口は？",
					"What can the ta93abe.com MCP server do?",
					"get_site_overview で公開ページを要約して",
				],
			},
			{
				identifier: `urn:air:${SITE_HOST}:agent:site`,
				displayName: SITE_TITLE,
				type: "application/a2a-agent-card+json",
				url: `${SITE_URL}/.well-known/agent-card.json`,
				description:
					"A2A Agent Card for the public ta93abe.com portfolio site.",
				tags: ["a2a", "portfolio"],
				capabilities: ["site-overview"],
				representativeQueries: [
					"ta93abe.com のエージェントは何ができる？",
					"What can the ta93abe.com agent do?",
					"List the public sections of this site.",
				],
			},
			{
				identifier: `urn:air:${SITE_HOST}:skills:index`,
				displayName: "Agent Skills index",
				type: "application/agent-skills+json",
				url: `${SITE_URL}/.well-known/agent-skills/index.json`,
				description:
					"Index of Agent Skills published by ta93abe.com for crawl and discovery.",
				tags: ["skills", "discovery"],
				capabilities: ["site-overview"],
				representativeQueries: [
					"ta93abe.com の Agent Skills 一覧を出して",
					"Which agent skills does this site publish?",
					"Where is the skills index for ta93abe.com?",
				],
			},
			{
				identifier: `urn:air:${SITE_HOST}:skill:site-overview`,
				displayName: "Site Overview skill",
				type: "application/agent-skills+md",
				url: `${SITE_URL}/.well-known/agent-skills/site-overview/SKILL.md`,
				description:
					"Skill for understanding public content, discovery files, and crawl preferences on ta93abe.com.",
				tags: ["skill", "portfolio", "discovery"],
				capabilities: ["site-overview"],
				representativeQueries: [
					"How should an agent crawl ta93abe.com?",
					"ta93abe.com の公開セクションと発見 URL はどこ？",
					"Where are the public sections and discovery URLs?",
				],
			},
			{
				identifier: `urn:air:${SITE_HOST}:catalog:api`,
				displayName: "API Catalog",
				// RFC 9727. ARD は application/* 拡張を info として許可し、ard-schema の score は落とさない。
				type: "application/linkset+json",
				url: `${SITE_URL}/.well-known/api-catalog`,
				description:
					"RFC 9727 linkset of machine-readable discovery documents on ta93abe.com.",
				tags: ["api-catalog", "linkset", "discovery"],
				capabilities: ["api-catalog"],
				representativeQueries: [
					"ta93abe.com の API catalog はどこ？",
					"Where is the RFC 9727 api-catalog for this site?",
					"List the discovery APIs on ta93abe.com",
				],
			},
			// llms.txt / auth.md は人間・LLM 向け文書。ARD 標準 discovery type
			// ではない（text/plain、profile 無し text/markdown）ので entries に載せない。
			// 配信は /llms.txt（text/plain）と /auth.md（text/markdown）のまま。
			// 辿り先は host.documentationUrl と api-catalog の service-doc（TA-2529）。
		],
	};
}
