#!/usr/bin/env node
/**
 * Cross-check the built node against the PUBLISHED OpenAPI spec.
 *
 * The node hard-codes paths, body property names and enums. The spec at
 * https://www.cliphi.com/cliphi-actions.json is the contract every other
 * integration reads. Nothing stops the two drifting except this check, so run
 * it before publishing and in CI.
 *
 * Zero dependencies, like the package itself. Node 20+ has global fetch.
 *
 *   node scripts/verify-against-openapi.js
 *   node scripts/verify-against-openapi.js ../../frontend/public/cliphi-actions.json
 */
const fs = require('fs');

const SPEC_URL = 'https://www.cliphi.com/cliphi-actions.json';
const failures = [];
const notes = [];

function check(cond, msg) {
	if (!cond) failures.push(msg);
}

async function loadSpec() {
	const local = process.argv[2];
	if (local) {
		notes.push(`spec source: local file ${local}`);
		return JSON.parse(fs.readFileSync(local, 'utf8'));
	}
	notes.push(`spec source: ${SPEC_URL}`);
	const r = await fetch(SPEC_URL);
	if (!r.ok) throw new Error(`spec fetch failed: HTTP ${r.status}`);
	return r.json();
}

// Turn an n8n routing url into an OpenAPI path:
//   =/jobs/{{$parameter["jobId"]}}  ->  /jobs/{job_id}
// The parameter NAMES differ by design (n8n uses camelCase display names), so
// compare shape, not identifiers.
function shapeOf(url) {
	return String(url)
		.replace(/^=/, '')
		.replace(/\{\{\s*\$parameter\[["'][^"']+["']\]\s*\}\}/g, '{}')
		.replace(/\{[^}]+\}/g, '{}');
}

(async () => {
	const spec = await loadSpec();
	const { Cliphi } = require('../dist/nodes/Cliphi/Cliphi.node.js');
	const { CliphiApi } = require('../dist/credentials/CliphiApi.credentials.js');
	const d = new Cliphi().description;
	const cred = new CliphiApi();

	// --- base URL matches the spec's server
	const server = (spec.servers || [])[0];
	check(
		server && d.requestDefaults.baseURL === server.url,
		`baseURL mismatch: node has ${d.requestDefaults.baseURL}, spec says ${server && server.url}`,
	);

	// --- auth header matches the spec's security scheme
	const schemes = (spec.components || {}).securitySchemes || {};
	const apiKeyScheme = Object.values(schemes).find((s) => s.type === 'apiKey');
	const nodeHeader = Object.keys(cred.authenticate.properties.headers || {})[0];
	check(
		apiKeyScheme && apiKeyScheme.in === 'header' && apiKeyScheme.name === nodeHeader,
		`auth header mismatch: node sends ${nodeHeader}, spec wants ${apiKeyScheme && apiKeyScheme.name}`,
	);

	// --- every node operation maps to a real spec path+method
	const specShapes = new Map();
	for (const [p, item] of Object.entries(spec.paths || {})) {
		for (const [m, op] of Object.entries(item)) {
			if (!['get', 'post', 'patch', 'put', 'delete'].includes(m)) continue;
			specShapes.set(`${m.toUpperCase()} ${shapeOf(p)}`, op);
		}
	}
	const ops = (d.properties.find((p) => p.name === 'operation') || {}).options || [];
	check(ops.length > 0, 'node exposes no operations');

	for (const o of ops) {
		const key = `${o.routing.request.method} ${shapeOf(o.routing.request.url)}`;
		const specOp = specShapes.get(key);
		check(!!specOp, `operation "${o.value}" targets ${key}, which is not in the spec`);
		if (!specOp) continue;

		// consequential flag: the billed operation must be flagged, others must not
		const flagged = specOp['x-openai-isConsequential'] === true;
		if (o.value === 'renderMoment') {
			check(flagged, 'renderMoment is not flagged isConsequential in the spec');
		} else {
			check(!flagged, `${o.value} is flagged isConsequential in the spec but is not the billed step`);
		}
	}

	// --- body properties the node sends must exist in the spec's request bodies
	const sendable = d.properties.flatMap((p) => (p.options && Array.isArray(p.options) ? p.options : [p]));
	const bodyProps = new Set(
		sendable
			.filter((p) => p.routing && p.routing.send && p.routing.send.type === 'body')
			.map((p) => p.routing.send.property),
	);
	const specBodyProps = new Set();
	for (const op of specShapes.values()) {
		const sch =
			((op.requestBody || {}).content || {})['application/json'] &&
			op.requestBody.content['application/json'].schema;
		for (const k of Object.keys((sch || {}).properties || {})) specBodyProps.add(k);
	}
	for (const p of bodyProps) {
		check(specBodyProps.has(p), `node sends body property "${p}" which no spec operation accepts`);
	}

	// --- the render shape option must exist (it lives in the Options collection since 0.1.4)
	check(!!sendable.find((p) => p.name === 'aspectRatio'), 'node has no aspectRatio option');

	// --- enums must match exactly (a stale option silently 422s at runtime)
	const renderSpec = specShapes.get('POST /jobs/{}/moments/{}/render');
	if (renderSpec) {
		const specAr =
			renderSpec.requestBody.content['application/json'].schema.properties.aspect_ratio.enum || [];
		const nodeAr = (sendable.find((p) => p.name === 'aspectRatio') || {}).options || [];
		const nodeVals = nodeAr.map((o) => o.value);
		check(
			specAr.length === nodeVals.length && specAr.every((v) => nodeVals.includes(v)),
			`aspect_ratio enum drift: node ${JSON.stringify(nodeVals)} vs spec ${JSON.stringify(specAr)}`,
		);
	}

	notes.forEach((n) => console.log(n));
	console.log(`checked ${ops.length} operations, ${bodyProps.size} body properties`);
	if (failures.length) {
		console.error('\nFAILED:');
		failures.forEach((f) => console.error('  - ' + f));
		process.exit(1);
	}
	console.log('OK: node matches the published OpenAPI contract');
})().catch((e) => {
	console.error('verification error:', e.message);
	process.exit(1);
});
