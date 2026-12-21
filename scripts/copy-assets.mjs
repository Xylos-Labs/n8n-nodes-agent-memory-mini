// Build helper only. It is not shipped in the npm package (see "files"
// in package.json) and never runs inside n8n.
import { copyFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

const assets = [
	['nodes/AgentMemory/agentMemory.svg', 'dist/nodes/AgentMemory/agentMemory.svg'],
	['nodes/AgentMemory/AgentMemory.node.json', 'dist/nodes/AgentMemory/AgentMemory.node.json'],
];

for (const [from, to] of assets) {
	await mkdir(dirname(to), { recursive: true });
	await copyFile(from, to);
}
