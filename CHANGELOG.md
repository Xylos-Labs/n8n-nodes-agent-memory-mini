# Changelog

## 0.1.0 - 2026-12-21

- First local build. Agent Memory Mini node with Remember, Recall, Search, List and Count operations over the agent-memory-mini HTTP server (`agent-memory serve`), plus an Agent Memory Mini API credential with base URL and bearer token.
- Design decision documented in the README: HTTP server instead of direct JSONL file access, to stay inside the verified community node rules (no file system or environment access), keep one ranking implementation, and support encrypted stores.
- Not yet published to npm.
