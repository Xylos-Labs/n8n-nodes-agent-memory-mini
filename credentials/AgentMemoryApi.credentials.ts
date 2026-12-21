import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class AgentMemoryApi implements ICredentialType {
	name = 'agentMemoryApi';
	displayName = 'Agent Memory Mini API';
	documentationUrl = 'https://github.com/Xylos-Labs/agent-memory-mini#http-server';

	properties: INodeProperties[] = [
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'http://127.0.0.1:8765',
			required: true,
			description:
				'Address of the agent-memory-mini server started with "agent-memory serve". Inside Docker, 127.0.0.1 is the container itself, so use the host address instead (for example http://host.docker.internal:8765).',
		},
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Bearer token printed by "agent-memory serve", or the value set in AGENT_MEMORY_TOKEN or passed with --token',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
			},
		},
	};

	// /health needs no auth, so test against /count to prove the token works.
	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/count',
			method: 'GET',
		},
	};
}
