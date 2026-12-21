import {
	NodeConnectionTypes,
	NodeOperationError,
	type IDataObject,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
} from 'n8n-workflow';
import {
	buildRequest,
	describeError,
	normalizeResponse,
	type Operation,
} from './client';

export class AgentMemory implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Agent Memory Mini',
		name: 'agentMemory',
		icon: 'file:agentMemory.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"]}}',
		description:
			'Remember and recall notes in a local-first agent-memory-mini store through its HTTP server',
		defaults: {
			name: 'Agent Memory Mini',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'agentMemoryApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Remember',
						value: 'remember',
						description: 'Save a note to the store',
						action: 'Remember a note',
					},
					{
						name: 'Recall',
						value: 'recall',
						description: 'Find notes by keyword, best match first',
						action: 'Recall notes',
					},
					{
						name: 'Search',
						value: 'search',
						description: 'Search note text only, best match first',
						action: 'Search notes',
					},
					{
						name: 'List',
						value: 'list',
						description: 'List the newest notes',
						action: 'List notes',
					},
					{
						name: 'Count',
						value: 'count',
						description: 'Count the notes in the store',
						action: 'Count notes',
					},
				],
				default: 'remember',
			},
			{
				displayName: 'Text',
				name: 'text',
				type: 'string',
				typeOptions: { rows: 3 },
				default: '',
				required: true,
				displayOptions: { show: { operation: ['remember'] } },
				description: 'The note to save',
			},
			{
				displayName: 'Tags',
				name: 'tags',
				type: 'string',
				default: '',
				displayOptions: { show: { operation: ['remember'] } },
				placeholder: 'ops, deploy',
				description:
					'Comma-separated tags. They are lowercased, deduplicated and sorted, matching the agent-memory-mini CLI.',
			},
			{
				displayName: 'Session',
				name: 'session',
				type: 'string',
				default: '',
				displayOptions: { show: { operation: ['remember'] } },
				placeholder: 'default',
				description: 'Session name for the note. Leave empty for the server default.',
			},
			{
				displayName: 'Query',
				name: 'query',
				type: 'string',
				default: '',
				displayOptions: { show: { operation: ['recall', 'search'] } },
				description:
					'Keywords to match. For recall, leave empty to get the newest notes.',
			},
			{
				displayName: 'Limit',
				name: 'limit',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 1000 },
				default: 5,
				displayOptions: { show: { operation: ['recall', 'search', 'list'] } },
				description: 'Maximum number of notes to return',
			},
			{
				displayName: 'Semantic Ranking',
				name: 'semantic',
				type: 'boolean',
				default: false,
				displayOptions: { show: { operation: ['recall'] } },
				description:
					'Whether to rank by TF-IDF meaning instead of plain keyword hits, computed locally by the server',
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const operation = this.getNodeParameter('operation', 0) as Operation;
		const credentials = await this.getCredentials('agentMemoryApi');
		const baseUrl = String(credentials.baseUrl ?? '');
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const request = buildRequest(operation, baseUrl, {
					text: operation === 'remember' ? String(this.getNodeParameter('text', i)) : '',
					tags: operation === 'remember' ? String(this.getNodeParameter('tags', i)) : '',
					session:
						operation === 'remember' ? String(this.getNodeParameter('session', i)) : '',
					query:
						operation === 'recall' || operation === 'search'
							? String(this.getNodeParameter('query', i))
							: '',
					limit:
						operation === 'recall' || operation === 'search' || operation === 'list'
							? Number(this.getNodeParameter('limit', i))
							: undefined,
					semantic:
						operation === 'recall'
							? Boolean(this.getNodeParameter('semantic', i))
							: false,
				});

				const response: unknown = await this.helpers.httpRequestWithAuthentication.call(
					this,
					'agentMemoryApi',
					{
						method: request.method,
						url: request.url,
						body: request.body,
						json: true,
					},
				);

				for (const entry of normalizeResponse(operation, response)) {
					returnData.push({ json: entry as IDataObject, pairedItem: { item: i } });
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: describeError(error) },
						pairedItem: { item: i },
					});
					continue;
				}
				throw new NodeOperationError(this.getNode(), describeError(error), {
					itemIndex: i,
				});
			}
		}

		return [returnData];
	}
}
