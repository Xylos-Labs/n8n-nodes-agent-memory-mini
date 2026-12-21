/**
 * Pure request-building and response-normalising logic for the
 * agent-memory-mini HTTP server (`agent-memory serve`).
 *
 * This module has no n8n imports and no file-system or environment access,
 * so it can be unit tested on its own and stays inside the rules for
 * verified n8n community nodes.
 *
 * Server endpoints (see the agent-memory-mini README, "HTTP server"):
 *   POST /remember            body: {"text": "...", "tags": ["ops"]}
 *   GET  /recall?q=&limit=&semantic=
 *   GET  /search?q=
 *   GET  /list?limit=
 *   GET  /count
 *   GET  /health              (no auth)
 * Every endpoint except /health needs an Authorization bearer token.
 */

export type Operation = 'remember' | 'recall' | 'search' | 'list' | 'count';

export interface RequestSpec {
	method: 'GET' | 'POST';
	url: string;
	body?: Record<string, unknown>;
}

export interface RememberInput {
	text: string;
	tags?: string;
	session?: string;
}

export interface RecallInput {
	query: string;
	limit?: number;
	semantic?: boolean;
}

export interface ListInput {
	limit?: number;
}

/** Trim a base URL and drop any trailing slashes. */
export function normalizeBaseUrl(baseUrl: string): string {
	const cleaned = (baseUrl ?? '').trim().replace(/\/+$/, '');
	if (!cleaned) throw new Error('Base URL must not be empty');
	if (!/^https?:\/\//i.test(cleaned)) {
		throw new Error('Base URL must start with http:// or https://');
	}
	return cleaned;
}

/**
 * Normalise a comma-separated tag string the same way agent-memory-mini
 * does on remember: lowercased, stripped, deduplicated and sorted.
 */
export function normalizeTags(tags: string | string[] | undefined): string[] {
	const parts = Array.isArray(tags) ? tags : (tags ?? '').split(',');
	const out = new Set<string>();
	for (const part of parts) {
		const tag = String(part).trim().toLowerCase();
		if (tag) out.add(tag);
	}
	return [...out].sort();
}

function clampLimit(limit: number | undefined, fallback: number): number {
	const value = Number(limit);
	if (!Number.isFinite(value) || value < 1) return fallback;
	return Math.min(Math.floor(value), 1000);
}

export function buildRememberRequest(baseUrl: string, input: RememberInput): RequestSpec {
	const text = (input.text ?? '').trim();
	if (!text) throw new Error('Text must not be empty');
	const body: Record<string, unknown> = { text, tags: normalizeTags(input.tags) };
	const session = (input.session ?? '').trim();
	if (session) body.session = session;
	return { method: 'POST', url: `${normalizeBaseUrl(baseUrl)}/remember`, body };
}

export function buildRecallRequest(baseUrl: string, input: RecallInput): RequestSpec {
	const params = new URLSearchParams();
	params.set('q', (input.query ?? '').trim());
	params.set('limit', String(clampLimit(input.limit, 5)));
	if (input.semantic) params.set('semantic', '1');
	return { method: 'GET', url: `${normalizeBaseUrl(baseUrl)}/recall?${params.toString()}` };
}

export function buildSearchRequest(baseUrl: string, input: RecallInput): RequestSpec {
	const params = new URLSearchParams();
	params.set('q', (input.query ?? '').trim());
	params.set('limit', String(clampLimit(input.limit, 5)));
	return { method: 'GET', url: `${normalizeBaseUrl(baseUrl)}/search?${params.toString()}` };
}

export function buildListRequest(baseUrl: string, input: ListInput): RequestSpec {
	const params = new URLSearchParams();
	params.set('limit', String(clampLimit(input.limit, 10)));
	return { method: 'GET', url: `${normalizeBaseUrl(baseUrl)}/list?${params.toString()}` };
}

export function buildCountRequest(baseUrl: string): RequestSpec {
	return { method: 'GET', url: `${normalizeBaseUrl(baseUrl)}/count` };
}

export function buildRequest(
	operation: Operation,
	baseUrl: string,
	input: RememberInput & RecallInput & ListInput,
): RequestSpec {
	switch (operation) {
		case 'remember':
			return buildRememberRequest(baseUrl, input);
		case 'recall':
			return buildRecallRequest(baseUrl, input);
		case 'search':
			return buildSearchRequest(baseUrl, input);
		case 'list':
			return buildListRequest(baseUrl, input);
		case 'count':
			return buildCountRequest(baseUrl);
		default:
			throw new Error(`Unknown operation: ${String(operation)}`);
	}
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Turn a server response into a flat list of output items.
 * Accepts a bare array, an object wrapping one under notes/results/items,
 * a single note object, or a count object. Unknown shapes pass through
 * as one item rather than being dropped.
 */
export function normalizeResponse(operation: Operation, response: unknown): JsonRecord[] {
	if (Array.isArray(response)) {
		return response.map((entry) => (isRecord(entry) ? entry : { value: entry }));
	}
	if (isRecord(response)) {
		for (const key of ['notes', 'results', 'items']) {
			const wrapped = response[key];
			if (Array.isArray(wrapped)) {
				return wrapped.map((entry) => (isRecord(entry) ? entry : { value: entry }));
			}
		}
		if (operation === 'count' && typeof response.count === 'number') {
			return [{ count: response.count }];
		}
		return [response];
	}
	if (operation === 'count' && typeof response === 'number') {
		return [{ count: response }];
	}
	return [{ value: response }];
}

/** Human-readable hint for the failures a local server usually causes. */
export function describeError(error: unknown): string {
	const message = error instanceof Error ? error.message : String(error);
	if (/401|unauthori[sz]ed/i.test(message)) {
		return 'The server rejected the token (401). Check that the credential token matches the token printed by "agent-memory serve" or set in AGENT_MEMORY_TOKEN.';
	}
	if (/ECONNREFUSED|fetch failed|network|ENOTFOUND|ETIMEDOUT/i.test(message)) {
		return 'Could not reach the agent-memory-mini server. Start it with "agent-memory serve" and check the base URL. Inside Docker, 127.0.0.1 is the container itself, so use the host address instead (for example http://host.docker.internal:8765).';
	}
	return message;
}
