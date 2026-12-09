import { describe, expect, it } from "vitest";

import {
	DID_WEB_PATH,
	aiCatalog,
	didWebDocument,
} from "../discovery/ai-catalog.ts";

const URN_PATTERN = /^urn:air:[a-zA-Z0-9.-]+(:[a-zA-Z0-9._-]+)+$/;
const HAS_JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/;
const HAS_LATIN = /[A-Za-z]/;
const SITE_URL = "https://ta93abe.com";

describe("ARD capability manifest", () => {
	it("uses ai-catalog specVersion 1.0 with a named, identifiable host", () => {
		const catalog = aiCatalog();

		expect(catalog.specVersion).toBe("1.0");
		expect(catalog.specVersion.length).toBeGreaterThan(0);
		expect(catalog.host.displayName).toBe("Takumi Abe / ta93abe");
		expect(catalog.host.identifier).toBe("did:web:ta93abe.com");
		expect(catalog.host.documentationUrl).toBe(`${SITE_URL}/llms.txt`);
		expect(catalog.entries.length).toBeGreaterThan(0);
	});

	it("publishes a did:web document that matches the catalog host identifier", () => {
		const catalog = aiCatalog();
		const did = didWebDocument();

		expect(did.id).toBe(catalog.host.identifier);
		expect(did.id).toBe("did:web:ta93abe.com");
		expect(did["@context"]).toEqual(["https://www.w3.org/ns/did/v1"]);
		expect(did.alsoKnownAs).toContain(`${SITE_URL}/`);
		expect(did.controller).toBe(did.id);
		expect(DID_WEB_PATH).toBe("/.well-known/did.json");
	});

	it("lists MCP, A2A, Agent Skills, and api-catalog as url-backed entries", () => {
		const urls = aiCatalog().entries.map((entry) => entry.url);

		expect(urls).toContain(`${SITE_URL}/.well-known/mcp/server-card.json`);
		expect(urls).toContain(`${SITE_URL}/.well-known/agent-card.json`);
		expect(urls).toContain(`${SITE_URL}/.well-known/agent-skills/index.json`);
		expect(urls).toContain(
			`${SITE_URL}/.well-known/agent-skills/site-overview/SKILL.md`,
		);
		expect(urls).toContain(`${SITE_URL}/.well-known/api-catalog`);
		expect(urls).not.toContain(`${SITE_URL}/llms.txt`);
		expect(urls).not.toContain(`${SITE_URL}/auth.md`);
	});

	it("uses ARD standard discovery types, not text/plain or bare text/markdown", () => {
		const byUrl = Object.fromEntries(
			aiCatalog().entries.map((entry) => [entry.url, entry.type]),
		);

		expect(byUrl[`${SITE_URL}/.well-known/mcp/server-card.json`]).toBe(
			"application/mcp-server-card+json",
		);
		expect(byUrl[`${SITE_URL}/.well-known/agent-card.json`]).toBe(
			"application/a2a-agent-card+json",
		);
		expect(byUrl[`${SITE_URL}/.well-known/agent-skills/index.json`]).toBe(
			"application/agent-skills+json",
		);
		expect(
			byUrl[`${SITE_URL}/.well-known/agent-skills/site-overview/SKILL.md`],
		).toBe("application/agent-skills+md");
		expect(byUrl[`${SITE_URL}/.well-known/api-catalog`]).toBe(
			"application/linkset+json",
		);

		for (const entry of aiCatalog().entries) {
			expect(entry.type.startsWith("application/")).toBe(true);
			expect(entry.type).not.toBe("text/plain");
			expect(entry.type).not.toBe("text/markdown");
		}
	});

	it("gives every entry a domain-anchored URN, type, exclusive url, and 2-5 JP/EN queries", () => {
		for (const entry of aiCatalog().entries) {
			expect(entry.identifier).toMatch(URN_PATTERN);
			expect(entry.identifier.startsWith("urn:air:ta93abe.com:")).toBe(true);
			expect(entry.displayName.length).toBeGreaterThan(0);
			expect(entry.type.length).toBeGreaterThan(0);
			expect(entry.url.startsWith(SITE_URL)).toBe(true);
			expect("data" in entry).toBe(false);
			expect(entry.representativeQueries.length).toBeGreaterThanOrEqual(2);
			expect(entry.representativeQueries.length).toBeLessThanOrEqual(5);
			expect(
				entry.representativeQueries.some((query) => HAS_JAPANESE.test(query)),
				`${entry.identifier} should include a Japanese representativeQuery`,
			).toBe(true);
			expect(
				entry.representativeQueries.some((query) => HAS_LATIN.test(query)),
				`${entry.identifier} should include an English representativeQuery`,
			).toBe(true);
		}

		const identifiers = aiCatalog().entries.map((entry) => entry.identifier);
		expect(new Set(identifiers).size).toBe(identifiers.length);
	});
});
