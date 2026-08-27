import type {
	IAuthenticateGeneric,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class CliphiApi implements ICredentialType {
	name = 'cliphiApi';

	displayName = 'Cliphi API';

	documentationUrl = 'https://www.cliphi.com/docs/agents';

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

	// NO `test` block, deliberately.
	//
	// An n8n credential test needs an endpoint that returns 2xx cheaply with a
	// valid key. The Cliphi API has none today: createJob costs money, getJob
	// needs a real job id (a bogus one 404s, which n8n scores as a failed test
	// even when the key is perfect), and /demo is keyless so it would pass with
	// any key at all, including an empty one. A test that passes for a bad key
	// is worse than no test.
	//
	// Verified against the live API 2026-08-27: no key and an invalid key both
	// return 401 with the #320 error contract
	// ({error_code: "invalid_api_key", message: "Invalid or revoked API key.
	// Create a new one in Cliphi Studio under Settings -> API Keys.",
	// billed: false}). n8n surfaces that message on the first real run, so a
	// wrong key still fails loudly and tells the user how to fix it.
	//
	// Add a test here the day the API gains a cheap authenticated ping.
}
