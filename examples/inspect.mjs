// node examples/inspect.mjs file.jodnotes   — says what is inside
import { readFile } from 'node:fs/promises';
import { readJodnotes, pageSize } from '../lib/jodnotes.mjs';

const { manifest, pages, files } = await readJodnotes(await readFile(process.argv[2]));
console.log(`${manifest.title} (${manifest.documentType}, format ${manifest.formatVersion})`);
for (const page of pages) {
  const { width, height } = pageSize(page), kinds = {};
  for (const o of page.objects) { const k = o.error ? 'unreadable' : o.tool.split(/[?_]/)[0]; kinds[k] = (kinds[k] ?? 0) + 1; }
  console.log(`  page ${page.pageIndex + 1}: ${Math.round(width)} × ${Math.round(height)}, ${page.templateType},`, kinds);
}
const others = [...files.keys()].filter((n) => !/^(manifest|document)\.json$|^strokes\//.test(n));
if (others.length) console.log('  also:', others.join(', '));
