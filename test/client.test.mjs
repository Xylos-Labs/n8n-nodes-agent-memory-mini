import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const client = require('../dist/nodes/AgentMemory/client.js');
const { AgentMemory } = require('../dist/nodes/AgentMemory/AgentMemory.node.js');
const { AgentMemoryApi } = require('../dist/credentials/AgentMemoryApi.credentials.js');

test('normalizeTags lowercases, deduplicates and sorts like the CLI', () => {
	assert.deepEqual(client.normalizeTags(' Bug , AUTH ,bug'), ['auth', 'bug']);
	assert.deepEqual(client.normalizeTags(''), []);
	assert.deepEqual(client.normalizeTags(['Ops', ' ops ']), ['ops']);
});

test('normalizeBaseUrl trims trailing slashes and rejects bad URLs', () => {
	assert.equal(client.normalizeBaseUrl('http://127.0.0.1:8765/'), 'http://127.0.0.1:8765');
	assert.throws(() => client.normalizeBaseUrl(''), /must not be empty/);
	assert.throws(() => client.normalizeBaseUrl('127.0.0.1:8765'), /http/);
});

test('remember builds a POST with cleaned text, tags and session', () => {
	const request = client.buildRememberRequest('http://127.0.0.1:8765/', {
		text: '  deploys go through staging  ',
		tags: 'Ops, deploy',
		session: 'work',
	});
	assert.equal(request.method, 'POST');
	assert.equal(request.url, 'http://127.0.0.1:8765/remember');
	assert.deepEqual(request.body, {
		text: 'deploys go through staging',
		tags: ['deploy', 'ops'],
		session: 'work',
	});
	assert.throws(
		() => client.buildRememberRequest('http://127.0.0.1:8765', { text: '   ' }),
		/must not be empty/,
	);
});

test('recall, search, list and count build the documented endpoints', () => {
	assert.equal(
		client.buildRecallRequest('http://127.0.0.1:8765', { query: 'deploy gate', limit: 3 }).url,
		'http://127.0.0.1:8765/recall?q=deploy+gate&limit=3',
	);
	assert.equal(
		client.buildRecallRequest('http://127.0.0.1:8765', { query: 'deploy', semantic: true }).url,
		'http://127.0.0.1:8765/recall?q=deploy&limit=5&semantic=1',
	);
	assert.equal(
		client.buildSearchRequest('http://127.0.0.1:8765', { query: 'login' }).url,
		'http://127.0.0.1:8765/search?q=login&limit=5',
	);
	assert.equal(
		client.buildListRequest('http://127.0.0.1:8765', { limit: 99999 }).url,
		'http://127.0.0.1:8765/list?limit=1000',
	);
	assert.deepEqual(client.buildCountRequest('http://127.0.0.1:8765'), {
		method: 'GET',
		url: 'http://127.0.0.1:8765/count',
	});
});

test('normalizeResponse accepts arrays, wrapped arrays, notes and counts', () => {
	assert.deepEqual(client.normalizeResponse('recall', [{ id: 'a' }]), [{ id: 'a' }]);
	assert.deepEqual(client.normalizeResponse('recall', { notes: [{ id: 'b' }] }), [{ id: 'b' }]);
	assert.deepEqual(client.normalizeResponse('remember', { id: 'c', text: 'hi' }), [
		{ id: 'c', text: 'hi' },
	]);
	assert.deepEqual(client.normalizeResponse('count', { count: 7 }), [{ count: 7 }]);
	assert.deepEqual(client.normalizeResponse('count', 7), [{ count: 7 }]);
	assert.deepEqual(client.normalizeResponse('recall', []), []);
});

test('describeError gives local-server hints', () => {
	assert.match(client.describeError(new Error('Request failed with status code 401')), /token/);
	assert.match(client.describeError(new Error('connect ECONNREFUSED')), /agent-memory serve/);
	assert.equal(client.describeError(new Error('boom')), 'boom');
});

test('node and credential descriptions have the expected shape', () => {
	const node = new AgentMemory();
	assert.equal(node.description.name, 'agentMemory');
	assert.equal(node.description.credentials[0].name, 'agentMemoryApi');
	const operations = node.description.properties.find((p) => p.name === 'operation');
	assert.deepEqual(
		operations.options.map((o) => o.value),
		['remember', 'recall', 'search', 'list', 'count'],
	);
	const credential = new AgentMemoryApi();
	assert.equal(credential.name, 'agentMemoryApi');
	assert.equal(
		credential.properties.find((p) => p.name === 'apiToken').typeOptions.password,
		true,
	);
});

test('end to end against a mock serve API with bearer auth', async () => {
	const notes = [];
	const server = createServer((req, res) => {
		if (req.headers.authorization !== 'Bearer test-token') {
			res.writeHead(401, { 'content-type': 'application/json' });
			res.end(JSON.stringify({ error: 'unauthorized' }));
			return;
		}
		if (req.method === 'POST' && req.url === '/remember') {
			let raw = '';
			req.on('data', (chunk) => (raw += chunk));
			req.on('end', () => {
				const body = JSON.parse(raw);
				const note = { id: 'a1b2c3d4', session: 'default', ...body };
				notes.push(note);
				res.writeHead(200, { 'content-type': 'application/json' });
				res.end(JSON.stringify(note));
			});
			return;
		}
		if (req.method === 'GET' && req.url.startsWith('/recall')) {
			res.writeHead(200, { 'content-type': 'application/json' });
			res.end(JSON.stringify(notes));
			return;
		}
		res.writeHead(404);
		res.end();
	});
	await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
	try {
		const baseUrl = `http://127.0.0.1:${server.address().port}`;
		const send = async (request) => {
			const response = await fetch(request.url, {
				method: request.method,
				headers: {
					authorization: 'Bearer test-token',
					'content-type': 'application/json',
				},
				body: request.body ? JSON.stringify(request.body) : undefined,
			});
			assert.equal(response.status, 200);
			return response.json();
		};
		const saved = await send(
			client.buildRememberRequest(baseUrl, { text: 'deploy gate', tags: 'ops' }),
		);
		assert.deepEqual(client.normalizeResponse('remember', saved), [
			{ id: 'a1b2c3d4', session: 'default', text: 'deploy gate', tags: ['ops'] },
		]);
		const found = await send(client.buildRecallRequest(baseUrl, { query: 'deploy' }));
		assert.equal(client.normalizeResponse('recall', found).length, 1);
	} finally {
		await new Promise((resolve) => server.close(resolve));
	}
});
