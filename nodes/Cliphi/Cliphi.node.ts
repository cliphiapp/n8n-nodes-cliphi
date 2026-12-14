import type { INodeType, INodeTypeDescription } from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

/**
 * Cliphi node — declarative (routing) style on purpose.
 *
 * Two reasons, both load-bearing:
 *
 * 1. n8n verification requires ZERO runtime dependencies. A declarative node
 *    is routing configuration with no execute() body, so there is nothing to
 *    depend on and nothing for a reviewer to audit.
 *
 * 2. The three operations mirror the API exactly rather than collapsing into
 *    one "make clips" action. That is not laziness: Cliphi's whole consent
 *    model is previews-first, and rendering is the only billed, irreversible
 *    step. A single mega-operation would hide the one confirmation that
 *    matters and could quietly render a whole video's worth of clips.
 *
 * The submit -> wait -> render shape is what https://www.cliphi.com/agents/n8n
 * documents, so the node and the published guide cannot drift.
 *
 * Contract traced from https://www.cliphi.com/cliphi-actions.json (OpenAPI
 * 3.1.0), verified live 2026-08-27.
 */
export class Cliphi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Cliphi',
		name: 'cliphi',
		// Themed: the light file is the black mark (n8n's light canvas), the dark
		// file is the white one. Using a single black PNG would make the node
		// invisible for anyone running n8n in dark mode.
		icon: { light: 'file:cliphi.png', dark: 'file:cliphi.dark.png' },
		group: ['transform'],
		version: 1,
		// Required by @n8n/community-nodes (node-usable-as-tool). True is right
		// here: an AI agent asking for clips is the whole point of this node.
		usableAsTool: true,
		subtitle: '={{$parameter["operation"]}}',
		description: 'Turn a long video into ready-to-post vertical clips',
		defaults: {
			name: 'Cliphi',
		},
		// NodeConnectionTypes, not the 'main' literal. n8n ships TWO rulesets
		// that disagree here: eslint-plugin-n8n-nodes-base wants the literal,
		// @n8n/community-nodes wants the enum. The latter is what
		// scan-community-package runs, and that is what gates verification.
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'cliphiApi',
				required: true,
			},
		],
		requestDefaults: {
			baseURL: 'https://www.cliphi.com/api/v1',
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
			},
		},
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				default: 'submitVideo',
				options: [
					{
						name: 'Submit Video',
						value: 'submitVideo',
						description: 'Start a clip job from a video link. Returns a job ID in about two seconds.',
						action: 'Submit a video',
						routing: {
							request: {
								method: 'POST',
								url: '/jobs',
							},
						},
					},
					{
						name: 'Get Job',
						value: 'getJob',
						description: 'Check a job and collect its moments. Free preview links arrive here, before anything is rendered.',
						action: 'Get a job',
						routing: {
							request: {
								method: 'GET',
								url: '=/jobs/{{$parameter["jobId"]}}',
							},
						},
					},
					{
						name: 'Render Moment',
						value: 'renderMoment',
						description: 'Render one chosen moment into a finished clip. This is the billed step: it spends credits.',
						action: 'Render a moment',
						routing: {
							request: {
								method: 'POST',
								url: '=/jobs/{{$parameter["jobId"]}}/moments/{{$parameter["momentId"]}}/render',
							},
						},
					},
				],
			},

			// ---------------------------------------------------------- Submit
			{
				displayName: 'Video URL',
				name: 'videoUrl',
				type: 'string',
				default: '',
				required: true,
				placeholder: 'https://www.youtube.com/watch?v=...',
				description: 'Link to your long video. YouTube, a Twitch VOD, or a direct file URL.',
				displayOptions: { show: { operation: ['submitVideo'] } },
				routing: { send: { type: 'body', property: 'video_url' } },
			},
			{
				displayName: 'Options',
				name: 'submitOptions',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				displayOptions: { show: { operation: ['submitVideo'] } },
				options: [
					{
						displayName: 'Detection Instructions',
						name: 'instructions',
						type: 'string',
						default: '',
						placeholder: 'only the funny parts',
						description: 'Plain-language guidance for what to look for, in your own words. Leave empty to let Cliphi pick the strongest moments.',
						routing: { send: { type: 'body', property: 'instructions' } },
					},
					{
						displayName: 'End Time (Seconds)',
						name: 'end_time',
						type: 'number',
						default: 0,
						description: 'Only look at the video up to this point',
						routing: { send: { type: 'body', property: 'end_time' } },
					},
					{
						displayName: 'Force New Job',
						name: 'force_new',
						type: 'boolean',
						default: false,
						description: 'Whether to start a fresh job even when this video already has one in flight. This processes and bills again.',
						routing: { send: { type: 'body', property: 'force_new' } },
					},
					{
						displayName: 'Language',
						name: 'language',
						type: 'string',
						default: '',
						placeholder: 'en',
						description: 'ISO 639-1 code for transcription. Auto-detected when empty; setting it explicitly gives better results on videos that mix two languages.',
						routing: { send: { type: 'body', property: 'language' } },
					},
					{
						displayName: 'Quality',
						name: 'quality',
						type: 'options',
						default: '720p',
						description: 'Maximum source quality to download',
						options: [
							{ name: '720p', value: '720p' },
							{ name: '1080p', value: '1080p' },
						],
						routing: { send: { type: 'body', property: 'quality' } },
					},
					{
						displayName: 'Start Time (Seconds)',
						name: 'start_time',
						type: 'number',
						default: 0,
						description: 'Only look at the video from this point. Useful when you already know the good part is late in a long stream.',
						routing: { send: { type: 'body', property: 'start_time' } },
					},
				],
			},

			// --------------------------------------------------------- Get job
			{
				displayName: 'Job ID',
				name: 'jobId',
				type: 'string',
				default: '',
				required: true,
				description: 'The job ID returned by Submit Video',
				displayOptions: { show: { operation: ['getJob', 'renderMoment'] } },
			},
			{
				displayName: 'Options',
				name: 'getJobOptions',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				displayOptions: { show: { operation: ['getJob'] } },
				options: [
					{
						displayName: 'Wait for Seconds',
						name: 'wait',
						type: 'number',
						default: 0,
						description: 'Hold the request open up to this many seconds waiting for the job to finish. Leave at 0 to return immediately and poll with a Wait node instead.',
						typeOptions: { minValue: 0, maxValue: 60 },
						routing: { send: { type: 'query', property: 'wait' } },
					},
				],
			},

			// ---------------------------------------------------------- Render
			{
				displayName: 'Moment ID',
				name: 'momentId',
				type: 'string',
				default: '',
				required: true,
				description: 'The moment ID from Get Job. Render only moments the person actually chose.',
				displayOptions: { show: { operation: ['renderMoment'] } },
			},
			{
				displayName: 'Options',
				name: 'renderOptions',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				description: 'Leave empty for a 9:16 clip that is not rendered again if one already exists',
				displayOptions: { show: { operation: ['renderMoment'] } },
				options: [
					{
						displayName: 'Aspect Ratio',
						name: 'aspectRatio',
						type: 'options',
						default: '9:16',
						description: 'Shape of the finished clip',
						options: [
							{ name: '9:16 (Shorts, Reels, TikTok)', value: '9:16' },
							{ name: '4:5 (Instagram Feed)', value: '4:5' },
							{ name: '1:1 (Square)', value: '1:1' },
							{ name: '16:9 (YouTube, Landscape)', value: '16:9' },
						],
						routing: { send: { type: 'body', property: 'aspect_ratio' } },
					},
					{
						displayName: 'Render Again',
						name: 'force',
						type: 'boolean',
						default: false,
						description:
							'Whether to render again even though a clip already exists for this shape. This bills again. Leave off unless the person asked for a replacement',
						routing: { send: { type: 'body', property: 'force' } },
					},
				],
			},
		],
	};
}
