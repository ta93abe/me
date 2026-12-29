import { describe, expect, it } from "vitest";

import shippedBaseline from "./baseline.json" with { type: "json" };
import {
	evaluateAgentAuthProbe,
	evaluateMarkdownProbe,
	evaluateScan,
	flattenChecks,
	renderGithubAnnotations,
	renderSummary,
	shouldFailJob,
} from "./lib.mjs";

const baseline = {
	knownFailChecks: [
		"discoverability.dnsAid",
		"discovery.authMd",
		"discovery.ard",
	],
	ignoreGroups: ["commerce"],
};

const sampleScan = {
	url: "https://ta93abe.com",
	targetUrl: "https://ta93abe.com",
	scannedAt: "2026-09-16T16:26:39.762Z",
	level: 5,
	levelName: "Agent-Native",
	checks: {
		discoverability: {
			robotsTxt: {
				status: "pass",
				message: "robots.txt exists with valid format",
			},
			dnsAid: {
				status: "fail",
				message: "DNS-AID well-known entrypoint records not found",
			},
		},
		contentAccessibility: {
			markdownNegotiation: {
				status: "pass",
				message: "Site supports Markdown for Agents",
			},
		},
		discovery: {
			apiCatalog: {
				status: "pass",
				message: "API Catalog found with 1 API listed",
			},
			authMd: {
				status: "fail",
				message: "auth.md exists but agent_auth metadata was not found",
			},
			ard: {
				status: "fail",
				message: "ARD capability manifest not found",
			},
		},
		commerce: {
			x402: {
				status: "neutral",
				message: "x402 payment protocol not detected (not a commerce site)",
			},
		},
	},
};

describe("baseline.json", () => {
	it("tracks Search for Agents as the only known fail", () => {
		expect(shippedBaseline.knownFailChecks).toEqual([
			"contentAccessibility.searchForAgents",
		]);
		expect(shippedBaseline.markdownPaths.map((row) => row.path)).toEqual([
			"/",
			"/about/",
			"/blog/hello-world/",
			"/works/",
		]);
		expect(
			shippedBaseline.markdownPaths.every((row) => row.expectMarkdown),
		).toBe(true);
	});
});

describe("flattenChecks", () => {
	it("flattens nested groups into dotted ids", () => {
		const rows = flattenChecks(sampleScan.checks);
		expect(rows.map((row) => row.id)).toEqual([
			"discoverability.robotsTxt",
			"discoverability.dnsAid",
			"contentAccessibility.markdownNegotiation",
			"discovery.apiCatalog",
			"discovery.authMd",
			"discovery.ard",
			"commerce.x402",
		]);
		expect(
			rows.find((row) => row.id === "discoverability.dnsAid"),
		).toMatchObject({
			status: "fail",
			message: "DNS-AID well-known entrypoint records not found",
		});
	});
});

describe("evaluateScan", () => {
	it("keeps the three known fails informational and ignores commerce", () => {
		const result = evaluateScan(sampleScan, baseline);
		expect(result.level).toBe(5);
		expect(result.knownFails.map((row) => row.id)).toEqual([
			"discoverability.dnsAid",
			"discovery.authMd",
			"discovery.ard",
		]);
		expect(result.unexpectedFails).toEqual([]);
		expect(result.ignored.map((row) => row.id)).toEqual(["commerce.x402"]);
	});

	it("treats a previously passing check that now fails as a regression", () => {
		const scan = structuredClone(sampleScan);
		scan.checks.discovery.apiCatalog.status = "fail";
		scan.checks.discovery.apiCatalog.message = "API Catalog missing";
		const result = evaluateScan(scan, baseline);
		expect(result.unexpectedFails.map((row) => row.id)).toEqual([
			"discovery.apiCatalog",
		]);
	});

	it("reports a known fail that started passing", () => {
		const scan = structuredClone(sampleScan);
		scan.checks.discovery.ard.status = "pass";
		scan.checks.discovery.ard.message = "ARD catalog found";
		const result = evaluateScan(scan, baseline);
		expect(result.knownFails.map((row) => row.id)).not.toContain(
			"discovery.ard",
		);
		expect(result.newlyPassing.map((row) => row.id)).toEqual(["discovery.ard"]);
	});
});

describe("evaluateAgentAuthProbe", () => {
	it("passes when POST /agent/auth returns JSON 200", () => {
		expect(
			evaluateAgentAuthProbe({
				path: "/agent/auth",
				status: 200,
				contentType: "application/json; charset=utf-8",
			}),
		).toMatchObject({ ok: true, regression: false });
	});

	it("regresses when the endpoint is missing or non-JSON", () => {
		expect(
			evaluateAgentAuthProbe({
				path: "/agent/auth",
				status: 404,
				contentType: "text/html",
			}),
		).toMatchObject({ ok: false, regression: true });
	});
});

describe("evaluateMarkdownProbe", () => {
	it("accepts content-type that includes markdown", () => {
		expect(
			evaluateMarkdownProbe(
				{
					path: "/",
					status: 200,
					contentType: "text/markdown; charset=utf-8",
				},
				true,
			),
		).toMatchObject({ ok: true, regression: false });
	});

	it("flags homepage html as a regression", () => {
		expect(
			evaluateMarkdownProbe(
				{ path: "/", status: 200, contentType: "text/html" },
				true,
			),
		).toMatchObject({ ok: false, regression: true });
	});

	it("flags subpath html as a regression when markdown is expected", () => {
		expect(
			evaluateMarkdownProbe(
				{ path: "/about/", status: 200, contentType: "text/html" },
				true,
			),
		).toMatchObject({ ok: false, regression: true, unexpectedPass: false });
	});
});

describe("shouldFailJob", () => {
	it("stays green for the current known fails", () => {
		const result = evaluateScan(sampleScan, baseline);
		expect(
			shouldFailJob({
				...result,
				markdownRegressions: [],
				gateRegressions: true,
				gateKnownFails: false,
			}),
		).toBe(false);
	});

	it("fails when a passing check regresses and gating is on", () => {
		expect(
			shouldFailJob({
				unexpectedFails: [{ id: "discovery.apiCatalog" }],
				knownFails: [],
				markdownRegressions: [],
				gateRegressions: true,
				gateKnownFails: false,
			}),
		).toBe(true);
	});

	it("fails when POST /agent/auth stops returning JSON 200", () => {
		expect(
			shouldFailJob({
				unexpectedFails: [],
				knownFails: [],
				markdownRegressions: [],
				agentAuth: evaluateAgentAuthProbe({
					path: "/agent/auth",
					status: 404,
					contentType: "text/html",
				}),
				gateRegressions: true,
				gateKnownFails: false,
			}),
		).toBe(true);
	});

	it("fails the regression gate while dnsAid is still failing", () => {
		const scan = {
			checks: {
				discoverability: {
					dnsAid: {
						status: "fail",
						message:
							"DNS for AI Discovery (DNS-AID) well-known entrypoint records not found",
					},
				},
				contentAccessibility: {
					searchForAgents: {
						status: "fail",
						message: "No Search for Agents endpoint found",
					},
				},
			},
		};
		const result = evaluateScan(scan, shippedBaseline);
		expect(result.unexpectedFails.map((row) => row.id)).toEqual([
			"discoverability.dnsAid",
		]);
		expect(result.knownFails.map((row) => row.id)).toEqual([
			"contentAccessibility.searchForAgents",
		]);
		expect(
			shouldFailJob({
				...result,
				markdownRegressions: [],
				gateRegressions: true,
				gateKnownFails: false,
			}),
		).toBe(true);
		const lines = renderGithubAnnotations({ scan: result, markdown: [] });
		expect(
			lines.some(
				(line) =>
					line.startsWith("::error ") &&
					line.includes("discoverability.dnsAid"),
			),
		).toBe(true);
	});

	it("stays green once dnsAid passes", () => {
		const scan = {
			checks: {
				discoverability: {
					dnsAid: {
						status: "pass",
						message: "DNS-AID well-known entrypoint records found",
					},
				},
				contentAccessibility: {
					searchForAgents: {
						status: "fail",
						message: "No Search for Agents endpoint found",
					},
				},
			},
		};
		const result = evaluateScan(scan, shippedBaseline);
		expect(result.unexpectedFails).toEqual([]);
		expect(
			shouldFailJob({
				...result,
				markdownRegressions: [],
				gateRegressions: true,
				gateKnownFails: false,
			}),
		).toBe(false);
	});

	it("fails known remaining fails only when that gate is on", () => {
		expect(
			shouldFailJob({
				unexpectedFails: [],
				knownFails: [{ id: "discovery.ard" }],
				markdownRegressions: [],
				gateRegressions: true,
				gateKnownFails: true,
			}),
		).toBe(true);
	});
});

describe("renderSummary", () => {
	it("includes level, known fails, and markdown probe table", () => {
		const scan = evaluateScan(sampleScan, baseline);
		const markdown = [
			evaluateMarkdownProbe(
				{
					path: "/",
					status: 200,
					contentType: "text/markdown; charset=utf-8",
				},
				true,
			),
			evaluateMarkdownProbe(
				{ path: "/about/", status: 200, contentType: "text/html" },
				true,
			),
			evaluateMarkdownProbe(
				{
					path: "/blog/hello-world/",
					status: 200,
					contentType: "text/markdown; charset=utf-8",
				},
				true,
			),
		];
		const summary = renderSummary({
			scan,
			markdown,
			uiUrl: "https://isitagentready.com/ta93abe.com",
		});
		expect(summary).toContain("Level 5 Agent-Native");
		expect(summary).toContain("discoverability.dnsAid");
		expect(summary).toContain("/about/");
		expect(summary).toContain("text/html");
		expect(summary).toContain("<!-- agent-ready-scan -->");
		expect(summary).toContain("はゲートしません");
	});

	it("says known fails are gated when that flag is on", () => {
		const scan = evaluateScan(sampleScan, baseline);
		const summary = renderSummary({
			scan,
			markdown: [],
			uiUrl: "https://isitagentready.com/ta93abe.com",
			gateKnownFails: true,
		});
		expect(summary).toContain("もゲートします");
	});

	it("escapes pipes, newlines, and backticks in content-type cells", () => {
		const scan = evaluateScan(sampleScan, baseline);
		const markdown = [
			evaluateMarkdownProbe(
				{
					path: "/",
					status: 200,
					contentType: "text/html|bad\n`inject`",
				},
				true,
			),
		];
		const summary = renderSummary({
			scan,
			markdown,
			uiUrl: "https://isitagentready.com/ta93abe.com",
		});
		expect(summary).toContain("`text/html\\|bad 'inject'`");
	});
});

describe("renderGithubAnnotations", () => {
	it("warns on known fails and errors on regressions", () => {
		const scan = evaluateScan(sampleScan, baseline);
		scan.unexpectedFails = [
			{
				id: "discovery.apiCatalog",
				status: "fail",
				message: "API Catalog missing",
			},
		];
		const markdown = [
			evaluateMarkdownProbe(
				{ path: "/", status: 200, contentType: "text/html" },
				true,
			),
		];
		const lines = renderGithubAnnotations({ scan, markdown });
		expect(lines.some((line) => line.startsWith("::warning "))).toBe(true);
		expect(lines.some((line) => line.includes("discovery.apiCatalog"))).toBe(
			true,
		);
		expect(lines.some((line) => line.startsWith("::error "))).toBe(true);
		expect(lines.some((line) => line.includes("GET / markdown"))).toBe(true);
	});

	it("escapes workflow command metacharacters in external messages", () => {
		const scan = evaluateScan(sampleScan, baseline);
		scan.unexpectedFails = [
			{
				id: "discovery.apiCatalog",
				status: "fail",
				message: "100% broken\r\n::add-mask::secret",
			},
		];
		const lines = renderGithubAnnotations({ scan, markdown: [] });
		const errorLine = lines.find((line) =>
			line.includes("discovery.apiCatalog"),
		);
		expect(errorLine).toBe(
			"::error title=isitagentready::discovery.apiCatalog failed: 100%25 broken%0D%0A::add-mask::secret",
		);
	});
});
