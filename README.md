# .jodnotes file format

An open file format for handwriting notebooks: pages, digital ink with pressure and tilt, shapes, text, pictures, tables and PDF annotations in one ZIP file. This repository holds the full specification, a reader and writer in JavaScript, and sample files.

It is the format [Jodnotes](https://jodnotes.com) saves on iPad, iPhone and Android. Any app may read and write it, free or paid, with nothing to ask for.

[Specification](SPEC.md) · [Try a file in your browser](https://jodnotes.com/developers) · [JavaScript library](lib/jodnotes.mjs) · [Sample files](samples) · [Test vectors](test/vectors.json)

## At a glance

| | |
|---|---|
| Extension | `.jodnotes` |
| MIME type | `application/vnd.jodnotes` |
| Apple type identifier | `com.jodnotes.note` (declare as imported) |
| Container | ZIP (stored or deflated) |
| Metadata | JSON, UTF-8 |
| Ink and objects | Binary, big-endian, one file per page |
| Units | 1/72 inch, origin at the top left |
| Format version | 1 |
| Encryption or signing | None |

## Inside a file

```
notebook.jodnotes                 (ZIP)
├── manifest.json                 what the file is                  required
├── document.json                 the notebook and its pages        required
├── strokes/<page id>.bin         every object on one page
├── assets/<sha-256>.image        pictures (PNG, JPEG, WebP)
├── vectors/<sha-256>.svg         SVG drawings
├── pdf/source.pdf                the PDF under the ink
├── audio/                        recordings
├── media/<sha-256>.<ext>         sounds and videos on a page
└── extras/<kind>.json            mind map, flowchart, flashcards, form, typed note
```

## Quick start

Node 20 or newer, or any current browser. No dependencies.

```bash
git clone https://github.com/studiojodhaus-design/jodnotes-format.git
```

```bash
cd jodnotes-format && node examples/inspect.mjs samples/everything.jodnotes
```

```
One of everything (NOTEBOOK, format 1)
  page 1: 595 × 842, Blank, { TEXT: 5, Pen: 3, HIGHLIGHTER: 1, SHAPE: 6, IMAGE: 2 }
  page 2: 842 × 595, Grid, { Pen: 1, TEXT: 1 }
  also: assets/e78a889bfc2f4c7447115bec2207c75b3f09790b9fd1ae74b2c545bfd85b982f.image
```

To use the library in your own project:

```bash
npm install github:studiojodhaus-design/jodnotes-format
```

### Read

```js
import { readFile } from 'node:fs/promises';
import { readJodnotes, pageSize, paintOrder } from 'jodnotes-format';

const { manifest, pages } = await readJodnotes(await readFile('everything.jodnotes'));

for (const page of pages) {
  console.log(manifest.title, pageSize(page));
  for (const object of paintOrder(page.objects))
    console.log(object.tool, object.points.length);
}
```

### Write

```js
import { writeFile } from 'node:fs/promises';
import { writeJodnotes, textBox, stroke, argb } from 'jodnotes-format';

await writeFile('hello.jodnotes', await writeJodnotes({
  title: 'Hello',
  pages: [{ objects: [
    textBox('Hello', 60, 60, 300, 40, { size: 28 }),
    stroke([{ x: 60, y: 140 }, { x: 200, y: 150 }, { x: 340, y: 138 }],
      { color: argb('#2f6fed'), width: 2.4 }),
  ] }],
}));
```

Open the result in Jodnotes from Library → Import.

### Turn a page into SVG

```bash
node examples/to-svg.mjs samples/everything.jodnotes 1 > page.svg
```

<img src="docs/everything-page-1.svg" width="420" alt="Page 1 of samples/everything.jodnotes drawn as SVG: headings, ink strokes, a highlight, shapes, pictures, a sticky note and a table">

### Other languages

The format needs only a ZIP reader, JSON and big-endian numbers. [`examples/read.py`](examples/read.py) lists every object with the Python standard library:

```bash
python3 examples/read.py samples/hello.jodnotes
```

For your own implementation, check it against [`test/vectors.json`](test/vectors.json), which holds objects as Jodnotes writes them. [SPEC.md, section 9](SPEC.md#9-levels-of-support) names three levels of support: view, edit and full.

## Library

| Function | What it does |
|---|---|
| `readJodnotes(bytes, { mostBytes })` | Returns `manifest`, `document`, `pages` and `files` |
| `writeJodnotes({ title, pages, files, document, manifest })` | Returns the file as bytes |
| `stroke` `textBox` `shape` `addPicture` | Make objects |
| `paintOrder(objects)` | Bottom-to-top drawing order |
| `pageSize(page)` `bounds(object)` | Sizes |
| `decodeLayers` `decodeTable` `encodeTable` | Layers and tables |
| `decodeStrokes` `encodeStrokes` | One page's ink file |

The library does not yet read the sound and video part of a picture; such an object shows as its still picture.

## Questions

**How do I open a .jodnotes file?** In Jodnotes, or without any app at [jodnotes.com/developers](https://jodnotes.com/developers), where the file is read in your browser and not uploaded. It is also a ZIP archive, so any unzip tool shows what is inside.

**May my app support it?** Yes. See below. You may write "Opens .jodnotes files".

**Is Jodnotes open source?** No. The file format and the code here are open. The app is not.

## Licence

| | Licence |
|---|---|
| Code: `lib`, `examples`, `test` | [Apache License 2.0](LICENSE) |
| `SPEC.md` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `samples`, `test/vectors.json`, `docs` | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |

The Jodnotes app is not part of this: its source code, drawing engine, artwork, fonts and icons are not here and are not licensed by anything here. Using the app is covered by its [terms](https://jodnotes.com/terms). The name and logo have short rules of their own in [TRADEMARKS.md](TRADEMARKS.md).

## Help

Found a mistake, or a file the library cannot read? [Open an issue](https://github.com/studiojodhaus-design/jodnotes-format/issues). Please do not attach private notes; a small file that shows the problem is best. For a security problem see [SECURITY.md](SECURITY.md). To contribute see [CONTRIBUTING.md](CONTRIBUTING.md).
