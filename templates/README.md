# Workflow templates

Three importable n8n workflows for `n8n-nodes-cliphi`. Import any of them with
**Workflows → Import from File**, then pick your Cliphi credential.

| File | What it does |
| --- | --- |
| `01-podcast-to-preview-approval.json` | Every new episode in an RSS feed is submitted to Cliphi, polled until the moments are ready, and the FREE preview links are posted to Slack for a human to pick from. |
| `02-on-demand-from-form.json` | A public form takes a video link and a plain-language brief ("only the funny parts"), and emails back preview links when they are ready. |
| `03-render-approved-moments.json` | The render half. Feed it the moments a human approved and it renders them one at a time and files the clips. |

## Why none of them render automatically

Detection and previews produce nothing permanent, so they are safe to automate.
**Rendering is the only billed, irreversible step.** Templates get copied, and a
template that rendered everything it found would teach that pattern to everyone
who copied it, then bill them for it.

So 01 and 02 stop at preview links, and 03 is deliberately a separate workflow
you feed with approved picks. Join them with whatever approval step suits you:
a Slack reaction, a form, a Wait-for-webhook, a spreadsheet column.

## The polling shape

Cliphi is asynchronous. Submitting returns a `job_id` in about two seconds; the
work happens on Cliphi's machines. Every template uses the same loop:

```
Cliphi: submit  ->  Wait  ->  Cliphi: check job  ->  IF status = completed ?
                      ^                                    |
                      +------------- no -------------------+
```

`Get Job` also takes **Wait for Seconds** (up to 60), which holds the request
open server-side. For short videos that often lands the result in one call. For
long ones, keep the Wait-node loop: it costs nothing while it waits.

## Editing them

`npm run verify:templates` checks every template against the built node:
operations exist, parameters exist and apply to the operation they are set on,
required fields are present, and no connection points at a node that is not in
the file. It runs in CI and on publish. Run it after any edit.
