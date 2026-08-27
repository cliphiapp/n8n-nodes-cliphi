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
	 * Credential test.
	 *
	 * The Cliphi API has no cheap authenticated "ping" that returns 2xx
	 * (createJob costs money, getJob needs a real job id, /demo is keyless so it
	 * would pass for an empty key). Tracked as issue #344.
	 *
	 * So the test asks for a job id that cannot exist and reads the AUTH layer's
	 * answer instead of the resource's:
	 *
	 *   no / bad key  -> 401 invalid_api_key   (auth rejected it)   FAIL
	 *   good key      -> 404 job_not_found     (auth accepted it)   PASS
	 *
	 * `ignoreHttpStatusErrors` stops n8n treating the expected 404 as a failure,
	 * so only the rule below can fail the test. That means a wrong key fails
	 * loudly at credential-save time rather than halfway through someone's first
	 * workflow run, which is what the rule exists for.
	 *
	 * Replace this with GET /me the day #344 lands.
	 */
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://www.cliphi.com/api/v1',
			url: '/jobs/cliphi-credential-test',
			method: 'GET',
			ignoreHttpStatusErrors: true,
		},
		rules: [
			{
				type: 'responseCode',
				properties: {
					value: 401,
					message:
						'That key was rejected. Check you copied the whole key including the chp_live_ prefix, and that it has not been revoked in Cliphi under Settings, then API Keys.',
				},
			},
		],
	};
}
