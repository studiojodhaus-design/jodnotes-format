# The .jodnotes format

[Jodnotes](https://jodnotes.com) is a handwriting notebook for iPad, iPhone and Android. This is the full description of the file it saves, and a small library that reads and writes it, so any app can open a Jodnotes notebook.

- **[SPEC.md](SPEC.md)**: every byte of the format
- **[lib/jodnotes.mjs](lib/jodnotes.mjs)**: reader and writer in JavaScript. One file, no dependencies, for browsers and Node 20 or newer
- **[examples/](examples)**: look inside a file, turn a page into SVG, make new files
- **[samples/](samples)**: files to try
- **[test/vectors.json](test/vectors.json)**: objects as Jodnotes writes them, for testing your own code

## Read a file

```js
import { readFile } from 'node:fs/promises';
import { readJodnotes, pageSize, paintOrder } from './lib/jodnotes.mjs';

const { manifest, pages } = await readJodnotes(await readFile('samples/everything.jodnotes'));
for (const page of pages) {
  console.log(manifest.title, pageSize(page));
  for (const object of paintOrder(page.objects)) console.log(object.tool, object.points.length);
}
```

## Make one

```js
import { writeFile } from 'node:fs/promises';
import { writeJodnotes, textBox, stroke, argb } from './lib/jodnotes.mjs';

await writeFile('hello.jodnotes', await writeJodnotes({
  title: 'Hello',
  pages: [{ objects: [
    textBox('Hello', 60, 60, 300, 40, { size: 28 }),
    stroke([{ x: 60, y: 140 }, { x: 200, y: 150 }, { x: 340, y: 138 }], { color: argb('#2f6fed'), width: 2.4 }),
  ] }],
}));
```

Open it in Jodnotes from Library → Import.

## Try it

```
npm test
node examples/inspect.mjs samples/everything.jodnotes
node examples/to-svg.mjs samples/everything.jodnotes 1 > page.svg
```

## What you may do

Read, show, edit, convert and write `.jodnotes` files in any app or service, open or closed, free or paid. There is no fee, no registration and nothing to ask for. You may study `.jodnotes` files in any way you like to do that.

| | Licence |
|---|---|
| Code: `lib`, `examples`, `test` | [Apache License 2.0](LICENSE) |
| `SPEC.md` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `samples` and `test/vectors.json` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), no conditions |

**The Jodnotes app is not part of this.** Its source code, drawing engine, artwork, stickers, covers, fonts and icons are not here and are not licensed by anything here. Using the app is covered by its [terms](https://jodnotes.com/terms).

The name and logo have their own short rules: [TRADEMARKS.md](TRADEMARKS.md).

## Help

Found a mistake, or a file this library cannot read? Open an issue. Please do not attach private notes; a small file that shows the problem is best. For a security problem, see [SECURITY.md](SECURITY.md).
