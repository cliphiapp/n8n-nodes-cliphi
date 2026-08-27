// Icons are not TypeScript, so tsc does not emit them. Copy them next to the
// compiled node. Plain fs, no dependency: the package must stay zero-dep for
// n8n verification, and that includes the build path staying boring.
const fs = require('fs');
const path = require('path');

const roots = ['nodes', 'credentials'];
let copied = 0;

for (const root of roots) {
  if (!fs.existsSync(root)) continue;
  for (const dir of walk(root)) {
    for (const f of fs.readdirSync(dir)) {
      if (!/\.(svg|png)$/i.test(f)) continue;
      const out = path.join('dist', dir);
      fs.mkdirSync(out, { recursive: true });
      fs.copyFileSync(path.join(dir, f), path.join(out, f));
      copied++;
    }
  }
}

function* walk(d) {
  yield d;
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) yield* walk(path.join(d, e.name));
  }
}

console.log(`copied ${copied} icon file(s) into dist/`);
