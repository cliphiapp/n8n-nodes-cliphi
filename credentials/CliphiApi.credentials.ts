import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class CliphiApi implements ICredentialType {
	name = 'cliphiApi';

	displayName = 'Cliphi API';

	documentationUrl = 'https://www.cliphi.com/docs/agents';

	// Required by @n8n/community-nodes (cred-class-field-icon-missing).
	// Themed pair: the black mark on light chrome, the white one on dark.
	icon = { light: 'file:cliphi.png', dark: 'file:cliphi.dark.png' } as const;

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			placeholder: 'chp_live_...',
			description:
				'Create one in Cliphi under Settings, then API Keys. A key can start jobs and render clips, which spends your credits, so treat it like a password.',
		},
	];

	// X-API-Key, per the published schema at https://www.cliphi.com/cliphi-actions.json.
	// The API also accepts Authorization: Bearer; the header form is used here
	// because it is the one the schema and the docs lead with.
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-API-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	/**
	 * Credential test: GET /me, the API's cheap authenticated identity call.
	 *
	 *   good key       -> 200 (who the key belongs to)   PASS
	 *   no / bad key   -> 401 invalid_api_key           FAIL
	 *
	 * Until 0.1.2 this read the auth layer's 401 through `ignoreHttpStatusErrors`
	 * on a job id that cannot exist. Current n8n (2.x) no longer applies a
	 * `responseCode` rule to that response, so every key passed. A plain
	 * request with no ignored errors fails on any non-2xx, which is exactly right.
	 */
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://www.cliphi.com/api/v1',
			url: '/me',
			method: 'GET',
		},
	};
}
