#!/usr/bin/env node
/**
 * Check every workflow template against the BUILT node.
 *
 * Templates are JSON written by hand. Nothing stops them referencing an
 * operation or parameter the node does not have, and a template that imports
 * with a broken node is worse than no template: it lands in someone's n8n and
 * fails at run time, in their workflow, with our name on it.
 *
 * Zero dependencies, like everything else here.
 *
 *   node scripts/verify-templates.js
 */
const fs = require('fs');
const path = require('path');

const TEMPLATES_DIR = path.join(__dirname, '..', 'templates');
const NODE_TYPE = 'n8n-nodes-cliphi.cliphi';

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); };

const { Cliphi } = require('../dist/nodes/Cliphi/Cliphi.node.js');
const desc = new Cliphi().description;

// operations the node actually exposes
const opProp = desc.properties.find((p) => p.name === 'operation');
const validOps = new Set((opProp.options || []).map((o) => o.value));

// every parameter name the node defines, including collection children
const validParams = new Set(['operation']);
for (const p of desc.properties) {
	validParams.add(p.name);
	if (Array.isArray(p.options) && p.type === 'collection') {
		for (const child of p.options) validParams.add(child.name);
	}
}

// collection parameters (Options sections); templates set their children inside them
const collectionNames = new Set(desc.properties.filter((p) => p.type === 'collection').map((p) => p.name));

// which params are legal for a given operation, per displayOptions
function allowedFor(op) {
	const allowed = new Set(['operation']);
	for (const p of desc.properties) {
		const show = p.displayOptions && p.displayOptions.show;
		if (!show || !show.operation || show.operation.includes(op)) {
			allowed.add(p.name);
			if (Array.isArray(p.options) && p.type === 'collection') {
				for (const child of p.options) allowed.add(child.name);
			}
		}
	}
	return allowed;
}

if (!fs.existsSync(TEMPLATES_DIR)) {
	console.error(`no templates directory at ${TEMPLATES_DIR}`);
	process.exit(1);
}

const files = fs.readdirSync(TEMPLATES_DIR).filter((f) => f.endsWith('.json'));
check(files.length > 0, 'templates directory contains no .json files');

let cliphiNodeCount = 0;

for (const f of files) {
	let wf;
	try {
		wf = JSON.parse(fs.readFileSync(path.join(TEMPLATES_DIR, f), 'utf8'));
	} catch (e) {
		failures.push(`${f}: not valid JSON (${e.message})`);
		continue;
	}

	check(typeof wf.name === 'string' && wf.name.length > 0, `${f}: missing a name`);
	check(Array.isArray(wf.nodes) && wf.nodes.length > 0, `${f}: no nodes`);
	check(wf.connections && typeof wf.connections === 'object', `${f}: no connections`);

	const names = new Set((wf.nodes || []).map((n) => n.name));

	// every connection endpoint must be a node that exists, in both directions
	for (const [from, conn] of Object.entries(wf.connections || {})) {
		check(names.has(from), `${f}: connection from unknown node "${from}"`);
		for (const outputs of Object.values(conn)) {
			for (const branch of outputs || []) {
				for (const link of branch || []) {
					check(names.has(link.node), `${f}: "${from}" connects to unknown node "${link.node}"`);
				}
			}
		}
	}

	for (const n of wf.nodes || []) {
		if (n.type !== NODE_TYPE) continue;
		cliphiNodeCount++;
		const p = n.parameters || {};

		check(validOps.has(p.operation), `${f}: node "${n.name}" uses unknown operation "${p.operation}"`);
		check(!!n.credentials && !!n.credentials.cliphiApi, `${f}: node "${n.name}" has no cliphiApi credential`);

		const allowed = allowedFor(p.operation);
		for (const key of Object.keys(p)) {
			if (collectionNames.has(key)) {
				check(allowed.has(key), `${f}: node "${n.name}" sets "${key}", which does not apply to operation "${p.operation}"`);
				for (const childKey of Object.keys(p[key] || {})) {
					check(validParams.has(childKey), `${f}: node "${n.name}" sets unknown option "${childKey}"`);
				}
				continue;
			}
			check(validParams.has(key), `${f}: node "${n.name}" sets unknown parameter "${key}"`);
			check(allowed.has(key), `${f}: node "${n.name}" sets "${key}", which does not apply to operation "${p.operation}"`);
		}

		// required fields for each operation must actually be set
		if (p.operation === 'submitVideo') check(!!p.videoUrl, `${f}: "${n.name}" has no videoUrl`);
		if (p.operation === 'getJob') check(!!p.jobId, `${f}: "${n.name}" has no jobId`);
		if (p.operation === 'renderMoment') {
			check(!!p.jobId, `${f}: "${n.name}" has no jobId`);
			check(!!p.momentId, `${f}: "${n.name}" has no momentId`);
		}
	}
}

console.log(`checked ${files.length} template(s), ${cliphiNodeCount} Cliphi node(s)`);
if (failures.length) {
	console.error('\nFAILED:');
	failures.forEach((f) => console.error('  - ' + f));
	process.exit(1);
}
console.log('OK: every template matches the built node');
