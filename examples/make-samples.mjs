// node examples/make-samples.mjs   — writes the files in samples/. Everything in them is drawn by this script.
import { writeFile, mkdir } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';
import { writeJodnotes, stroke, textBox, shape, addPicture, encodeTable, argb } from '../lib/jodnotes.mjs';

const START = Date.UTC(2026, 0, 1), id = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
let count = 0; const next = (o) => ({ ...o, id: id(++count) });
const at = () => START + (count + 1) * 1000;
const INK = argb('#1b1f27'), BLUE = argb('#2f6fed');
const wave = (x, y, length, k) => Array.from({ length: 60 }, (_, i) => ({ x: x + (length * i) / 59, y: y + Math.sin(i / 3 + k) * 9 * Math.cos(i / 11), pressure: 0.35 + 0.3 * Math.abs(Math.sin(i / 7)), time: at() + i * 8 }));
const fixed = (n) => ({ manifest: { documentId: id(900 + n), createdAt: START }, now: START });

/** a PNG of soft diagonal bands, made here so the sample holds nobody's picture */
function png(w, h) {
  const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return ~c >>> 0; };
  const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = Math.sin((x + y) / 14) * 0.5 + 0.5; rows.set([47 + 150 * v, 111 + 110 * v, 237], y * (w * 3 + 1) + 1 + x * 3); }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

await mkdir('samples', { recursive: true });

// 1. The smallest useful file: one page, one line of ink, one text box.
await writeFile('samples/hello.jodnotes', await writeJodnotes({
  ...fixed(1), title: 'Hello', pages: [{ id: id(801), createdAt: START, objects: [
    next(textBox('Hello from another app.', 60, 60, 420, 40, { at: at(), size: 28, color: INK })),
    next(stroke(wave(60, 140, 320, 0), { at: at(), color: BLUE, width: 2.4, tool: 'Pen_Ball' })),
  ] }],
}));

// 2. One of nearly everything.
const files = {}, page1 = id(802), page2 = id(803);
const text = 'Bold, italic, blue, H2O and a link';
const first = [
  next(textBox('One of everything', 48, 40, 400, 44, { at: at(), size: 30, weight: 700, font: 'Serif', color: INK, heading: 1 })),
  next(textBox(text, 48, 100, 460, 30, { at: at(), size: 18, color: INK, runs: [{ start: 0, end: 4, bold: true }, { start: 6, end: 12, italic: true }, { start: 14, end: 18, color: BLUE }, { start: 21, end: 22, script: 'sub' }, { start: 30, end: 34, underline: true, link: 'https://jodnotes.com/developers' }] })),
  next(textBox('ลายมือไทย 日本語 😀', 48, 136, 460, 30, { at: at(), size: 18, color: INK })),
  next(stroke(wave(48, 210, 300, 1), { at: at(), color: INK, width: 2, tool: 'Pen_Ball' })),
  next(stroke(wave(48, 240, 300, 2), { at: at(), color: INK, width: 2.6, tool: 'Pen_Fountain' })),
  next(stroke(wave(48, 270, 300, 3).map((p) => ({ ...p, tilt: 0.6 })), { at: at(), color: argb('#5b616b'), width: 2.6, tool: 'Pen_Pencil?grade=2B' })),
  next(stroke([{ x: 44, y: 210 }, { x: 352, y: 210 }], { at: at(), color: argb('#66ffd84d'), width: 18, tool: 'HIGHLIGHTER' })),
  next(shape('Rectangle', 380, 196, 70, 50, { at: at(), color: INK, fill: argb('#332f6fed') })),
  next(shape('Ellipse', 466, 196, 60, 50, { at: at(), color: INK })),
  next(shape('Triangle', 380, 262, 70, 50, { at: at(), color: INK, params: 'v=2;rot=15.0' })),
  next(shape('Arrow', 466, 300, 70, -30, { at: at(), color: BLUE, line: 2.5 })),
  next(shape('Line', 380, 336, 156, 0, { at: at(), color: INK, lineStyle: 'ShortDash' })),
  next(shape('Resistor', 380, 356, 156, 40, { at: at(), color: INK })),
  next(await addPicture(files, png(240, 160), 48, 320, 180, 120, { at: at(), rotation: -4 })),
  next(await addPicture(files, png(240, 160), 250, 330, 100, 100, { at: at(), crop: { left: 0.2, top: 0.05, right: 0.8, bottom: 0.95, shape: 'Ellipse', cornerRadius: 0, outline: [] } })),
  next(textBox('A sticky note', 400, 440, 130, 130, { at: at(), size: 18, color: INK, background: argb('#fff3a3'), sticky: true })),
  next(textBox(encodeTable([['Day', 'Pages'], ['Monday', '4'], ['Tuesday', '7']], { rowHeight: 34 }), 48, 480, 300, 102, { at: at(), size: 15, color: INK, table: true })),
];
await writeFile('samples/everything.jodnotes', await writeJodnotes({
  ...fixed(2), title: 'One of everything', files,
  document: { tags: ['sample'], bookmarkedPageIds: [page2], outline: [{ title: 'Objects', pageIndex: 0, depth: 0 }, { title: 'Grid', pageIndex: 1, depth: 0 }] },
  pages: [
    { id: page1, createdAt: START, objects: first },
    { id: page2, createdAt: START, templateType: 'Grid', orientation: 'Landscape', pdfWidth: 841.8898, pdfHeight: 595.2756, lineSpacing: 24, objects: [
      next(stroke(wave(80, 200, 600, 4), { at: at(), color: BLUE, width: 3, tool: 'Pen_Natural' })),
      next({ ...textBox('Back to the first page', 80, 100, 300, 30, { at: at(), size: 18, color: BLUE }), link: `jodnotes://note/${id(902)}?page=${page1}` }),
    ] },
  ],
}));

// 3. A mind map: an ordinary page and one extra file.
const mind = { v: 1, root: 'a', layout: 'Tree', dir: 'Right', edge: 'Curved', theme: '', auto: true, nodes: [{ id: 'a', t: 'Plants', x: 0, y: 0 }, { id: 'b', p: 'a', t: 'Roots', x: 260, y: -60 }, { id: 'c', p: 'a', t: 'Leaves', x: 260, y: 60 }], links: [] };
await writeFile('samples/mind-map.jodnotes', await writeJodnotes({ ...fixed(3), title: 'Plants', pages: [{ id: id(804), createdAt: START }], files: { 'extras/mindmap.json': JSON.stringify(mind) } }));
