import { describe, expect, it, vi } from "vitest";

import {
	A2A_ENDPOINT,
	A2A_PATH,
	A2A_PREFERRED_TRANSPORT,
	A2A_PROTOCOL_VERSION,
	a2aAgentCard,
	handleA2a,
	handleA2aRpc,
} from "../agent-card.ts";

const SITE_URL = "https://ta93abe.com";
const MCP_ENDPOINT = `${SITE_URL}/mcp`;

describe("a2aAgentCard", () => {
	const card = a2aAgentCard();

	it("uses the current A2A 0.3 fields current clients require", () => {
		expect(card.protocolVersion).toBe(A2A_PROTOCOL_VERSION);
		expect(card.preferredTransport).toBe(A2A_PREFERRED_TRANSPORT);
		expect(card.url).toBe(A2A_ENDPOINT);
		expect(card.securitySchemes).toEqual({});
		expect(card.security).toEqual([{}]);
	});

	it("does not keep the deprecated authentication.schemes shape", () => {
		expect(card).not.toHaveProperty("authentication");
	});

	it("does not advertise /mcp or the site origin as an A2A interface", () => {
		expect(card.url).not.toBe(MCP_ENDPOINT);
		expect(card.url).not.toBe(SITE_URL);
		expect(card.url).toBe(A2A_ENDPOINT);
		expect(card.supportedInterfaces.map((iface) => iface.url)).toEqual([
			A2A_ENDPOINT,
		]);
		expect(card.additionalInterfaces.map((iface) => iface.url)).toEqual([
			A2A_ENDPOINT,
		]);
		expect(JSON.stringify(card.supportedInterfaces)).not.toContain("/mcp");
		expect(JSON.stringify(card.additionalInterfaces)).not.toContain("/mcp");
	});

	it("declares a supportedInterfaces entry with protocolBinding", () => {
		expect(card.supportedInterfaces).toEqual([
			{
				url: A2A_ENDPOINT,
				protocolBinding: A2A_PREFERRED_TRANSPORT,
				protocolVersion: "0.3",
			},
		]);
	});

	it("uses MIME types for default input and output modes", () => {
		expect(card.defaultInputModes).toEqual(["text/plain"]);
		expect(card.defaultOutputModes).toEqual(["text/plain"]);
	});

	it("tells agents to discover via MCP and llms.txt and not to use /mcp as A2A", () => {
		expect(card.description).toMatch(/MCP/i);
		expect(card.description).toMatch(/llms\.txt/);
		expect(card.description).toContain(A2A_ENDPOINT);

		const skill = card.skills.find((entry) => entry.id === "site-overview");
		expect(skill).toBeDefined();
		expect(skill?.description).toMatch(/MCP/i);
		expect(skill?.description).toMatch(/llms\.txt/);
		expect(skill?.description).toContain(A2A_PATH);
	});
});

describe("handleA2aRpc", () => {
	it("answers message/send with a site overview message", () => {
		const result = handleA2aRpc(
			{
				jsonrpc: "2.0",
				id: 1,
				method: "message/send",
				params: {
					message: {
						role: "user",
						parts: [{ kind: "text", text: "What is this site?" }],
						messageId: "msg-1",
					},
				},
			},
			"# overview",
		);

		expect(result.status).toBe(200);
		expect(result.body).toEqual(
			expect.objectContaining({
				jsonrpc: "2.0",
				id: 1,
				result: expect.objectContaining({
					kind: "message",
					role: "agent",
					parts: [{ kind: "text", text: "# overview" }],
				}),
			}),
		);
	});

	it("does not treat MCP initialize as an A2A method", () => {
		const result = handleA2aRpc(
			{ jsonrpc: "2.0", id: "mcp", method: "initialize" },
			"# overview",
		);

		expect(result.body).toEqual({
			jsonrpc: "2.0",
			id: "mcp",
			error: { code: -32601, message: "Method not found" },
		});
	});

	it("rejects malformed JSON-RPC payloads with 400 Invalid Request", () => {
		for (const payload of [
			null,
			[],
			{ id: 1, method: "message/send" },
			{ jsonrpc: "2.0", id: 1 },
			{ jsonrpc: "2.0", id: { bad: true }, method: "message/send" },
		]) {
			const result = handleA2aRpc(payload, "# overview");
			expect(result.status).toBe(400);
			expect(result.body).toMatchObject({
				jsonrpc: "2.0",
				error: { code: -32600, message: "Invalid Request" },
			});
		}
	});
});

function jsonResponder(request: Request, value: unknown, init?: ResponseInit) {
	const headers = new Headers(init?.headers);
	headers.set("Content-Type", "application/json; charset=utf-8");
	return new Response(
		request.method.toUpperCase() === "HEAD" ? null : JSON.stringify(value),
		{ ...init, headers },
	);
}

describe("handleA2a HTTP endpoint", () => {
	it("answers OPTIONS preflight with 204 CORS without loading site overview", async () => {
		const loader = vi.fn(async () => "# overview");
		const request = new Request(A2A_ENDPOINT, { method: "OPTIONS" });
		const response = await handleA2a(request, loader, (value, init) =>
			jsonResponder(request, value, init),
		);
		expect(response.status).toBe(204);
		expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
		expect(response.headers.get("Allow")).toContain("POST");
		expect(loader).not.toHaveBeenCalled();
	});

	it("returns 405 with CORS for GET/HEAD without loading site overview", async () => {
		const loader = vi.fn(async () => "# overview");
		const headReq = new Request(A2A_ENDPOINT, { method: "HEAD" });
		const headRes = await handleA2a(headReq, loader, (value, init) =>
			jsonResponder(headReq, value, init),
		);
		expect(headRes.status).toBe(405);
		expect(headRes.headers.get("Access-Control-Allow-Origin")).toBe("*");
		expect(await headRes.text()).toBe("");
		expect(loader).not.toHaveBeenCalled();
	});

	it("enforces Content-Type and body size limits and loads overview lazily", async () => {
		const loader = vi.fn(async () => "# overview");
		const badType = new Request(A2A_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": "text/plain" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "message/send" }),
		});
		const res415 = await handleA2a(badType, loader, (value, init) =>
			jsonResponder(badType, value, init),
		);
		expect(res415.status).toBe(415);
		expect(res415.headers.get("Access-Control-Allow-Origin")).toBe("*");
		expect(loader).not.toHaveBeenCalled();

		const huge = new Request(A2A_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				jsonrpc: "2.0",
				id: 1,
				method: "message/send",
				params: { pad: "a".repeat(70_000) },
			}),
		});
		const res413 = await handleA2a(huge, loader, (value, init) =>
			jsonResponder(huge, value, init),
		);
		expect(res413.status).toBe(413);
		expect(loader).not.toHaveBeenCalled();

		const unknownMethod = new Request(A2A_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tasks/get" }),
		});
		const resUnknown = await handleA2a(unknownMethod, loader, (value, init) =>
			jsonResponder(unknownMethod, value, init),
		);
		expect(resUnknown.status).toBe(200);
		expect(loader).not.toHaveBeenCalled();

		const valid = new Request(A2A_ENDPOINT, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "message/send" }),
		});
		const resOk = await handleA2a(valid, loader, (value, init) =>
			jsonResponder(valid, value, init),
		);
		expect(resOk.status).toBe(200);
		expect(resOk.headers.get("Access-Control-Allow-Origin")).toBe("*");
		expect(resOk.headers.get("Cache-Control")).toBe("no-store");
		expect(loader).toHaveBeenCalledTimes(1);
	});
});
