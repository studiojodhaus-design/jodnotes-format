import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import * as J from '../lib/jodnotes.mjs';
import { pageToSvg } from '../examples/page-to-svg.mjs';

const hex = (b) => Buffer.from(b).toString('hex'), bytes = (h) => new Uint8Array(Buffer.from(h, 'hex'));
const vectors = JSON.parse(await readFile(new URL('vectors.json', import.meta.url)));
const samples = new URL('../samples/', import.meta.url);

test('objects written by Jodnotes read, and write back to the same bytes', () => {
  for (const [name, h] of Object.entries(vectors.objects)) assert.equal(hex(J.encodePayload(J.decodePayload(bytes(h)))), h, name);
  const o = J.decodePayload(bytes(vectors.objects.text));
  assert.equal(o.text.text, 'Hello สวัสดี 😀 \0 end'); assert.equal(o.text.heading, 2); assert.equal(o.text.sticky, true);
});

test('a graph carries what it was drawn from', () => {
  const o = J.decodePayload(bytes(vectors.objects.graph)), graph = JSON.parse(o.image.graph);
  assert.equal(graph.flat[0].f, 'y=x^(2)-4'); assert.equal(graph.space, false); assert.deepEqual(graph.pins, [[-1, 2, 0]]);
  graph.letters.a = 2; o.image.graph = JSON.stringify(graph);
  assert.equal(JSON.parse(J.decodePayload(J.encodePayload(o)).image.graph).letters.a, 2);
  assert.throws(() => J.encodePayload({ ...o, image: { ...o.image, graph: 'x'.repeat(65537) } }), /65536/);
});

test('small ink reads to the values Jodnotes reads', () => {
  for (const v of vectors.smallInk) {
    const o = J.decodePayload(bytes(v.bytes));
    assert.equal(o.format, 6); assert.deepEqual(o.points.map((p) => [p.x, p.y, p.pressure, p.time, p.tilt]), v.points);
  }
});

test('every sample opens, draws, and comes back unchanged', async () => {
  for (const name of await readdir(samples)) {
    const doc = await J.readJodnotes(await readFile(new URL(name, samples)));
    for (const page of doc.pages) { assert.ok(page.objects.every((o) => !o.error)); assert.ok(pageToSvg(page, doc.files).startsWith('<svg')); }
    const again = await J.readJodnotes(await J.writeJodnotes(doc));
    assert.deepEqual([...again.files.keys()].sort(), [...doc.files.keys()].sort());
    for (const [entry, data] of doc.files) if (!entry.endsWith('t.json')) assert.equal(hex(again.files.get(entry)), hex(data), entry);
  }
});

test('an object nobody changed keeps bytes this library does not know', () => {
  const strange = bytes(vectors.objects.pen + '444e5a5a01020304');
  const file = J.encodeStrokes([{ id: 'a', tool: 'Pen_Ball', color: -1, width: 2, createdAt: 5, error: 'kept', payload: strange }]);
  const [o] = J.decodeStrokes(file);
  assert.equal(o.error, undefined);
  assert.equal(hex(J.encodeStrokes([o])), hex(file));
  assert.notEqual(hex(J.encodeStrokes([{ ...o, locked: true }])), hex(file));
});

test('one unreadable object does not lose the others', () => {
  const good = J.stroke([{ x: 1, y: 1 }, { x: 2, y: 2 }]);
  const out = J.decodeStrokes(J.encodeStrokes([{ ...good, error: 'x', payload: Uint8Array.of(0, 0, 0, 99, 0, 0, 0, 1) }, good]));
  assert.match(out[0].error, /format 99/); assert.equal(out[1].points.length, 2);
});

test('strings: emoji, Thai and an empty character survive', () => {
  const file = J.encodeStrokes([{ ...J.stroke([{ x: 0, y: 0 }]), id: 'a😀ก\0b', groupId: 'กลุ่ม' }]);
  const [o] = J.decodeStrokes(file); assert.equal(o.id, 'a😀ก\0b'); assert.equal(o.groupId, 'กลุ่ม');
  assert.ok(hex(file).includes('eda0bdedb880') && hex(file).includes('c080'));
});

test('highlighter goes under ink, and over an older picture', () => {
  const pen = J.stroke([{ x: 0, y: 0 }, { x: 9, y: 9 }], { at: 1 }), mark = J.stroke([{ x: 0, y: 5 }, { x: 9, y: 5 }], { at: 3, tool: 'HIGHLIGHTER' });
  assert.deepEqual(J.paintOrder([pen, mark]), [mark, pen]);
  const picture = { id: 'p', tool: 'IMAGE', color: 0, width: 0, createdAt: 2, points: [{ x: 0, y: 0 }, { x: 9, y: 9 }], image: { asset: 'x', order: 2, rotation: 0 } };
  assert.deepEqual(J.paintOrder([picture, mark, { ...pen, createdAt: 4 }]).map((o) => o.createdAt), [2, 3, 4]);
});

test('damaged and hostile files are refused', async () => {
  const good = await J.writeJodnotes({ title: 'x', pages: [{}] });
  await assert.rejects(J.readJodnotes(new TextEncoder().encode('jod 1\nhello')), J.JodnotesError);
  await assert.rejects(J.readJodnotes(good.slice(0, good.length - 40)), J.JodnotesError);
  await assert.rejects(J.readJodnotes(await J.writeJodnotes({ pages: [{}], files: { '../evil': new Uint8Array(1) } })), /Unsafe path/);
  await assert.rejects(J.readJodnotes(await J.writeJodnotes({ pages: [{}], files: { 'extras/big.json': new Uint8Array(5e6) } }), { mostBytes: 1e6 }), /too large/);
  // A part that unpacks to more than the directory says.
  const lie = await J.writeJodnotes({ pages: [{}], files: { 'extras/big.json': new Uint8Array(5e6) } }), at = Buffer.from(lie).lastIndexOf('extras/big.json') - 46;
  new DataView(lie.buffer).setUint32(at + 24, 10, true);
  await assert.rejects(J.readJodnotes(lie), J.JodnotesError);
  const newer = await J.writeJodnotes({ pages: [{}] }), doc = await J.readJodnotes(newer);
  assert.equal(doc.manifest.formatVersion, 1);
});

test('random bytes never hang or crash the object reader', () => {
  let seed = 7; const next = () => (seed = (seed * 48271) % 2147483647);
  const all = [...Object.values(vectors.objects), ...vectors.smallInk.map((v) => v.bytes)].map(bytes);
  for (let i = 0; i < 20000; i++) {
    const b = all[i % all.length].slice(); for (let k = 0; k < 3; k++) b[next() % b.length] = next() & 255;
    try { J.decodePayload(b); } catch (e) { assert.ok(e instanceof J.JodnotesError, e.stack); }
  }
});

test('tables read back', () => {
  const t = J.decodeTable(J.encodeTable([['a\tb', 'c\nd'], ['\\', '']]));
  assert.deepEqual(t.cells.map((r) => r.map((c) => c.text)), [['a\tb', 'c\nd'], ['\\', '']]);
});

test('nothing in a file can add markup to the drawing', () => {
  const evil = '"><script>x</script>', page = { id: 'p', orientation: 'Portrait', templateType: 'Ruled', lineSpacing: evil, lineWidth: evil, paperColor: evil, customPaperColor: evil, layers: [], objects: [
    J.shape(evil, 0, 0, 9, 9, { params: `v=2;rot=${evil}`, lineStyle: evil }), J.shape('Triangle', 0, 0, 9, 9, { params: `v=2;apex=${evil}`, lineStyle: 'Solid' }), J.textBox(evil, 0, 0, 9, 9, { align: evil, font: evil, weight: evil, rotation: 0, runs: [{ start: 0, end: 3, font: evil, link: evil, script: evil, size: evil }] }),
  ] };
  assert.ok(!pageToSvg(page, new Map()).includes('<script'));
});
