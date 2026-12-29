import {
	DEFAULT_MAX_JSON_BODY_BYTES,
	isPlainObject,
	isValidJsonRpcId,
	readBoundedJsonBody,
	type JsonRpcId,
} from "./http-utils.ts";
import {
	CONTENT_SIGNAL,
	SITE_HOST,
	SITE_TITLE,
	SITE_URL,
} from "./site-constants.ts";

const MCP_SERVER_CARD = `${SITE_URL}/.well-known/mcp/server-card.json`;
const LLMS_TXT = `${SITE_URL}/llms.txt`;

export const A2A_PATH = "/a2a";
export const A2A_PROTOCOL_VERSION = "0.3.0";
export const A2A_PREFERRED_TRANSPORT = "JSONRPC";
export const A2A_ENDPOINT = `${SITE_URL}${A2A_PATH}`;
export const A2A_MAX_BODY_BYTES = DEFAULT_MAX_JSON_BODY_BYTES;

const A2A_ALLOW = "POST, OPTIONS";
const A2A_CORS_ALLOW_HEADERS = "Content-Type";
const A2A_CORS_MAX_AGE = "86400";

export type AgentInterface = {
	type?: string;
	url?: string;
	protocolBinding?: string;
	protocolVersion?: string;
	transport?: string;
};

export type AgentSkill = {
	id: string;
	name: string;
	description: string;
	tags: string[];
	examples?: string[];
};

export type A2AAgentCard = {
	protocolVersion: string;
	name: string;
	description: string;
	url: string;
	preferredTransport: string;
	additionalInterfaces: { url: string; transport: string }[];
	provider: { organization: string; url: string };
	version: string;
	documentationUrl: string;
	capabilities: {
		streaming: boolean;
		pushNotifications: boolean;
		stateTransitionHistory: boolean;
		extendedAgentCard: boolean;
	};
	securitySchemes: Record<string, never>;
	security: Record<string, never>[];
	defaultInputModes: string[];
	defaultOutputModes: string[];
	supportedInterfaces: AgentInterface[];
	skills: AgentSkill[];
};

type A2aJsonResponse = (value: unknown, init?: ResponseInit) => Response;
export type A2aOverviewSource = string | (() => Promise<string>);

function applyA2aCorsHeaders(headers: Headers): void {
	headers.set("Access-Control-Allow-Origin", "*");
	headers.set("Access-Control-Allow-Methods", A2A_ALLOW);
	headers.set("Access-Control-Allow-Headers", A2A_CORS_ALLOW_HEADERS);
}

function withA2aCors(response: Response): Response {
	const headers = new Headers(response.headers);
	applyA2aCorsHeaders(headers);
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers,
	});
}

export function a2aAgentCard(): A2AAgentCard {
	return {
		protocolVersion: A2A_PROTOCOL_VERSION,
		name: SITE_TITLE,
		description:
			`${SITE_TITLE} portfolio: blog posts, slides, tools, gadgets, and social links. ` +
			`A2A JSON-RPC is at ${A2A_ENDPOINT} (message/send). ` +
			"Do not send A2A methods to /mcp. " +
			`Discover content via MCP (${MCP_SERVER_CARD}) or ${LLMS_TXT}.`,
		url: A2A_ENDPOINT,
		preferredTransport: A2A_PREFERRED_TRANSPORT,
		additionalInterfaces: [
			{
				url: A2A_ENDPOINT,
				transport: A2A_PREFERRED_TRANSPORT,
			},
		],
		provider: {
			organization: SITE_TITLE,
			url: SITE_URL,
		},
		version: "1.0.0",
		documentationUrl: LLMS_TXT,
		capabilities: {
			streaming: false,
			pushNotifications: false,
			stateTransitionHistory: false,
			extendedAgentCard: false,
		},
		securitySchemes: {},
		security: [{}],
		defaultInputModes: ["text/plain"],
		defaultOutputModes: ["text/plain"],
		supportedInterfaces: [
			{
				url: A2A_ENDPOINT,
				protocolBinding: A2A_PREFERRED_TRANSPORT,
				protocolVersion: "0.3",
			},
		],
		skills: [
			{
				id: "site-overview",
				name: "Site Overview",
				description:
					"Provides a concise overview of the public sections and discovery URLs on ta93abe.com. " +
					`Use A2A message/send on ${A2A_PATH}, MCP tool get_site_overview, or GET /llms.txt. ` +
					"Do not send A2A methods such as message/send to /mcp.",
				tags: ["portfolio", "blog", "discovery", "mcp", "a2a"],
				examples: [
					"What is ta93abe.com?",
					"List the public sections of this site.",
				],
			},
		],
	};
}

function jsonRpcError(
	id: JsonRpcId,
	code: number,
	message: string,
): { jsonrpc: "2.0"; id: JsonRpcId; error: { code: number; message: string } } {
	return {
		jsonrpc: "2.0",
		id,
		error: { code, message },
	};
}

function siteOverviewMessage(overview: string) {
	return {
		kind: "message",
		role: "agent",
		messageId: crypto.randomUUID(),
		parts: [
			{
				kind: "text",
				text: overview,
			},
		],
	};
}

function validateA2aRpcPayload(
	payload: unknown,
): { ok: true; id: JsonRpcId; method: string } | { ok: false; id: JsonRpcId } {
	if (!isPlainObject(payload)) {
		return { ok: false, id: null };
	}

	const hasId = Object.hasOwn(payload, "id");
	if (hasId && !isValidJsonRpcId(payload.id)) {
		return { ok: false, id: null };
	}
	const id: JsonRpcId = hasId ? (payload.id as JsonRpcId) : null;

	if (
		payload.jsonrpc !== "2.0" ||
		typeof payload.method !== "string" ||
		payload.method.length === 0
	) {
		return { ok: false, id };
	}

	return { ok: true, id, method: payload.method };
}

export function handleA2aRpc(
	payload: unknown,
	overview: string,
): { status: number; body: unknown } {
	const validated = validateA2aRpcPayload(payload);
	if (!validated.ok) {
		return {
			status: 400,
			body: jsonRpcError(validated.id, -32600, "Invalid Request"),
		};
	}

	if (validated.method === "message/send") {
		return {
			status: 200,
			body: {
				jsonrpc: "2.0",
				id: validated.id,
				result: siteOverviewMessage(overview),
			},
		};
	}

	return {
		status: 200,
		body: jsonRpcError(validated.id, -32601, "Method not found"),
	};
}

export async function handleA2a(
	request: Request,
	overviewSource: A2aOverviewSource,
	jsonResponse: A2aJsonResponse,
): Promise<Response> {
	const method = request.method.toUpperCase();
	if (method === "OPTIONS") {
		const headers = new Headers({
			Allow: A2A_ALLOW,
			"Access-Control-Max-Age": A2A_CORS_MAX_AGE,
			"Content-Signal": CONTENT_SIGNAL,
		});
		applyA2aCorsHeaders(headers);
		return new Response(null, { status: 204, headers });
	}

	if (method !== "POST") {
		return withA2aCors(
			jsonResponse(
				{
					name: `${SITE_HOST} A2A endpoint`,
					description:
						"Send JSON-RPC 2.0 POST requests. Supported method: message/send.",
					url: A2A_ENDPOINT,
					preferredTransport: A2A_PREFERRED_TRANSPORT,
				},
				{
					status: 405,
					headers: {
						Allow: A2A_ALLOW,
						"Cache-Control": "no-store",
					},
				},
			),
		);
	}

	const parsed = await readBoundedJsonBody(request, A2A_MAX_BODY_BYTES);
	if (!parsed.ok) {
		if (parsed.reason === "unsupported_media_type") {
			return withA2aCors(
				jsonResponse(jsonRpcError(null, -32600, "Unsupported Media Type"), {
					status: 415,
					headers: { "Cache-Control": "no-store" },
				}),
			);
		}
		if (parsed.reason === "payload_too_large") {
			return withA2aCors(
				jsonResponse(jsonRpcError(null, -32600, "Payload Too Large"), {
					status: 413,
					headers: { "Cache-Control": "no-store" },
				}),
			);
		}
		return withA2aCors(
			jsonResponse(jsonRpcError(null, -32700, "Parse error"), {
				status: 400,
				headers: { "Cache-Control": "no-store" },
			}),
		);
	}

	const validated = validateA2aRpcPayload(parsed.value);
	if (!validated.ok) {
		return withA2aCors(
			jsonResponse(jsonRpcError(validated.id, -32600, "Invalid Request"), {
				status: 400,
				headers: { "Cache-Control": "no-store" },
			}),
		);
	}

	if (validated.method === "message/send") {
		const overview =
			typeof overviewSource === "function"
				? await overviewSource()
				: overviewSource;
		return withA2aCors(
			jsonResponse(
				{
					jsonrpc: "2.0",
					id: validated.id,
					result: siteOverviewMessage(overview),
				},
				{
					status: 200,
					headers: { "Cache-Control": "no-store" },
				},
			),
		);
	}

	return withA2aCors(
		jsonResponse(jsonRpcError(validated.id, -32601, "Method not found"), {
			status: 200,
			headers: { "Cache-Control": "no-store" },
		}),
	);
}
