# n8n-nodes-agent-memory-mini

An n8n community node for [agent-memory-mini](https://github.com/Xylos-Labs/agent-memory-mini), the local-first JSONL memory store for coding agents. Remember notes from a workflow, then recall them later by keyword, with no hosted service and no account.

Created by Umesh Tharuka Malaviarachchi at Xylos Labs.

## Operations

- **Remember** - save a note, with optional comma-separated tags and session
- **Recall** - find notes by keyword, best match first, with optional semantic (TF-IDF) ranking
- **Search** - search note text only, best match first
- **List** - list the newest notes
- **Count** - count the notes in the store

Each matching note comes out as its own n8n item, in the same JSON shape the agent-memory-mini CLI prints (`id`, `timestamp`, `session`, `text`, `tags`).

## Setup

1. Install and start the agent-memory-mini HTTP server on a machine your n8n instance can reach:

   ```bash
   pip install agent-memory-mini
   agent-memory serve
   ```

   It binds `127.0.0.1:8765` by default and prints a generated bearer token. To choose the token yourself, set `AGENT_MEMORY_TOKEN` or pass `--token`.

2. In n8n, install this community node (Settings, then Community Nodes, then Install, with the package name `n8n-nodes-agent-memory-mini`), or install it into a self-hosted instance with npm.

3. Add an **Agent Memory Mini API** credential:
   - **Base URL** - `http://127.0.0.1:8765` when n8n and the server run on the same host. If n8n runs in Docker, `127.0.0.1` is the container itself, so use the host address instead, for example `http://host.docker.internal:8765`. The server must also be reachable at that address, which may mean a non-localhost `--host` bind. Read the security note below first.
   - **API Token** - the token from step 1.

4. Add the **Agent Memory Mini** node to a workflow and pick an operation.

## Design decision: HTTP server, not the JSONL file

agent-memory-mini stores notes in one JSONL file, and a TypeScript JSONL store with the same format exists in the Mastra plugin, so reading and writing that file directly from this node would work and would need no server. This node deliberately does not do that. It talks to `agent-memory serve` over HTTP instead, for four reasons:

1. **Verified community nodes may not touch the file system or read environment variables.** n8n's verification guidelines forbid both, and the community package scanner checks for them. A file-based node could only ever be an unverified node, installable on self-hosted n8n but never listed for n8n Cloud. The HTTP design keeps the verified route open.
2. **One ranking implementation.** The Python core ranks recall with BM25, optional semantic TF-IDF, sessions, tags and graph links. A TypeScript file reader would have to reimplement that and would drift, exactly as the simpler keyword scorer in the Mastra store already differs.
3. **Encrypted stores keep working.** The server can open an encrypted store with its passphrase in its own environment. A direct file reader cannot, and this node never sees the passphrase.
4. **Writes stay serialised.** The server owns the file, so workflow runs cannot interleave partial JSONL lines with CLI or MCP writes.

The cost is real and worth stating plainly: a server process must be running, and n8n must be able to reach it. On n8n Cloud that means exposing your server through a tunnel or a TLS reverse proxy, which weakens the local-first promise. For a purely local, self-hosted setup this node is a clean fit. For Cloud, think carefully before exposing a memory store to the internet.

## Security

- Every endpoint except `/health` requires the bearer token. Keep it long and random, and treat it like a password.
- The server binds localhost by default. Do not expose the port publicly as plain HTTP. Put a reverse proxy with TLS, and ideally its own auth, in front first, or reach it over a VPN or SSH tunnel.
- Notes can contain anything your workflows save. Review what you remember before sharing a store.

## Development

```bash
npm install
npm test
```

`npm test` builds the TypeScript and runs the unit tests, including an end-to-end test against a mock server with bearer auth. The pure request and response logic lives in `nodes/AgentMemory/client.ts` with no n8n imports, so it can be tested on its own.

## Publishing and verification route

This package is built to the current n8n community node format: the name starts with `n8n-nodes-`, `keywords` includes `n8n-community-node-package`, the compiled node and credential are registered under the `n8n` attribute in `package.json`, the licence is MIT, and there are no runtime dependencies (`n8n-workflow` is a peer dependency provided by n8n itself).

To publish and seek verification:

1. Push this package to a public GitHub repository and make sure the `repository` URL in `package.json` points at it.
2. Publish to npm from a GitHub Actions workflow with an npm provenance statement. Since 1 May 2026, n8n requires provenance for verified nodes, so a package published from a laptop will not be accepted for verification.
3. Run `npx @n8n/scan-community-package n8n-nodes-agent-memory-mini` against the published package and fix anything it flags.
4. Submit the package through the n8n Creator Portal. Reviews can take up to four weeks.
5. Expect one hard question at review: this node talks to a server the user runs themselves, usually on localhost, so on n8n Cloud it only works if that server is reachable over the internet. Verification may still be refused on that ground. The unverified route, installing from npm into a self-hosted instance, works regardless.

Scaffolding note: n8n recommends building verified nodes with the `n8n-node` tool (`npm create @n8n/node`). This package follows the same layout and metadata by hand. Before submitting for verification, run the tool's lint checks against it and fix anything they flag.

## Licence

MIT. See [LICENSE](LICENSE).

Created by Umesh Tharuka Malaviarachchi at Xylos Labs.
