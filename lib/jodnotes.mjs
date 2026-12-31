// Reads and writes .jodnotes files. No dependencies; works in browsers and in Node 20 or newer.
// The format is described in SPEC.md. Licensed under the Apache License 2.0.

export const FORMAT_VERSION = 1;
export const LIMITS = { strokes: 2_000_000, strokeBytes: 32 * 1024 * 1024, totalInkBytes: 1024 ** 3, points: 1_000_000 };

export const TEXT_FONTS = ['Serif', 'Sans', 'Monospace', 'Condensed', 'SerifMono', 'Casual', 'Cursive', 'SmallCaps', 'Light', 'Medium'];
export const LINE_STYLES = ['Solid', 'Dotted', 'LongDash', 'ShortDash', 'DotDash', 'MixedDash', 'Dashed'];
export const CROP_SHAPES = ['Rectangle', 'Ellipse', 'Freeform'];

/** What can go wrong with a file. */
export class JodnotesError extends Error {}
const check = (ok, message) => { if (!ok) throw new JodnotesError(message); };

// ---------------------------------------------------------------- bytes

/** Big-endian reader. */
class Reader {
  constructor(bytes, at = 0) { this.bytes = bytes; this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.at = at; }
  get left() { return this.bytes.length - this.at; }
  need(n) { check(n >= 0 && n <= this.left, 'Unexpected end of data.'); const p = this.at; this.at += n; return p; }
  u8() { return this.view.getUint8(this.need(1)); }
  u16() { return this.view.getUint16(this.need(2)); }
  i32() { return this.view.getInt32(this.need(4)); }
  i64() { return Number(this.view.getBigInt64(this.need(8))); }
  f32() { return this.view.getFloat32(this.need(4)); }
  bool() { return this.u8() !== 0; }
  take(n) { const p = this.need(n); return this.bytes.subarray(p, p + n); }
  /** "short string": 2 length bytes, then modified UTF-8 (each UTF-16 unit on its own, NUL as C0 80) */
  str() {
    const b = this.take(this.u16()); let s = '';
    for (let i = 0; i < b.length;) {
      const c = b[i];
      if (c < 0x80) { s += String.fromCharCode(c); i += 1; }
      else if (c >> 5 === 6) { check(i + 1 < b.length, 'Malformed string.'); s += String.fromCharCode(((c & 31) << 6) | (b[i + 1] & 63)); i += 2; }
      else { check(c >> 4 === 14 && i + 2 < b.length, 'Malformed string.'); s += String.fromCharCode(((c & 15) << 12) | ((b[i + 1] & 63) << 6) | (b[i + 2] & 63)); i += 3; }
    }
    return s;
  }
  /** "long string": 4 length bytes, then ordinary UTF-8 */
  text() { return utf8.decode(this.take(this.i32())); }
  /** zig-zag varint */
  varint() {
    let r = 0n, shift = 0n;
    for (;;) { const b = this.u8(); r |= BigInt(b & 127) << shift; if (!(b & 128)) break; shift += 7n; check(shift <= 63n, 'Invalid number.'); }
    return Number((r >> 1n) ^ -(r & 1n));
  }
  /** true, and past it, when the next four bytes are [mark]; otherwise nothing is read */
  mark(mark) { if (this.left < 4 || this.view.getInt32(this.at) !== mark) return false; this.at += 4; return true; }
}

/** Big-endian writer. */
class Writer {
  constructor() { this.buffer = new Uint8Array(256); this.view = new DataView(this.buffer.buffer); this.size = 0; }
  room(n) {
    if (this.size + n > this.buffer.length) { const b = new Uint8Array(Math.max(this.buffer.length * 2, this.size + n)); b.set(this.buffer); this.buffer = b; this.view = new DataView(b.buffer); }
    const p = this.size; this.size += n; return p;
  }
  u8(v) { const p = this.room(1); this.view.setUint8(p, v); }
  i32(v) { const p = this.room(4); this.view.setInt32(p, v); }
  i64(v) { const p = this.room(8); this.view.setBigInt64(p, BigInt(Math.trunc(v))); }
  f32(v) { const p = this.room(4); this.view.setFloat32(p, v); }
  bool(v) { this.u8(v ? 1 : 0); }
  raw(b) { const p = this.room(b.length); this.buffer.set(b, p); }
  str(s) {
    const out = [];
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c > 0 && c < 0x80) out.push(c); else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63)); else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    check(out.length <= 65535, 'A short string holds at most 65535 bytes.');
    this.u8(out.length >> 8); this.u8(out.length & 255); this.raw(Uint8Array.from(out));
  }
  text(s) { const b = encoder.encode(s); this.i32(b.length); this.raw(b); }
  done() { return this.buffer.slice(0, this.size); }
}
const utf8 = new TextDecoder(), encoder = new TextEncoder();

// ---------------------------------------------------------------- one object

// Optional blocks inside an object start with one of these (they spell DNOB, DNGR, … in ASCII).
const M = {
  common: 0x444e4f42, group: 0x444e4752, textStyle: 0x444e5444, textExtra: 0x444e5446, runs: 0x444e5452, runLinks: 0x444e544c, runFonts: 0x444e5456,
  runScripts: 0x444e5453, image: 0x444e494d, formula: 0x444e4d54, filter: 0x444e4946, crop: 0x444e4352, mask: 0x444e4d53, erase: 0x444e4552, frame: 0x444e4247, graph: 0x444e4750, link: 0x4a4e4c4b,
};
const GRAPH_BYTES = 65536;
const PRESSURE_SCALE = Math.fround(65535 / 4), TILT_SCALE = Math.fround(65535 / Math.fround(Math.PI));

function readPoints(r, format, count) {
  const points = new Array(count);
  if (format !== 6) {
    for (let i = 0; i < count; i++) { const x = r.f32(), y = r.f32(), pressure = r.f32(), time = r.i64(); points[i] = { x, y, pressure, time, tilt: r.bool() ? r.f32() : null }; }
    return points;
  }
  const flags = r.u8(); let time = r.i64(); const ox = r.f32(), oy = r.f32(); let qx = 0, qy = 0;
  check(Number.isFinite(ox) && Number.isFinite(oy), 'Invalid stroke origin.');
  for (let i = 0; i < count; i++) {
    qx += r.varint(); qy += r.varint(); time += r.varint();
    const pressure = Math.fround(r.u16() / PRESSURE_SCALE);
    const tilted = (flags & 1) !== 0 && ((flags & 2) === 0 || r.bool());
    points[i] = { x: Math.fround(ox + qx / 1024), y: Math.fround(oy + qy / 1024), pressure, time, tilt: tilted ? Math.fround(r.u16() / TILT_SCALE) : null };
  }
  return points;
}

const outline = (r, n) => Array.from({ length: n }, () => ({ x: r.f32(), y: r.f32() }));

function readRuns(r) {
  if (!r.mark(M.runs)) return [];
  const runs = Array.from({ length: r.i32() }, () => {
    const start = r.i32(), end = r.i32(), f = r.u8(), hasColor = r.bool(), color = r.i32(), size = r.f32(), run = { start, end };
    ['bold', 'italic', 'underline', 'strikethrough'].forEach((k, i) => { if (f & (1 << (2 * i))) run[k] = (f & (2 << (2 * i))) !== 0; });
    if (hasColor) run.color = color; if (size > 0) run.size = size;
    return run;
  });
  const each = (mark, read) => { if (!r.mark(mark)) return; for (let n = r.i32(); n > 0; n--) { const i = r.i32(); check(i in runs, 'Invalid text stretch.'); read(runs[i]); } r.mark(0); };
  each(M.runLinks, (run) => { run.link = r.text(); });
  each(M.runFonts, (run) => { run.font = r.text(); });
  each(M.runScripts, (run) => { run.script = r.u8() === 1 ? 'super' : 'sub'; });
  return runs;
}
function writeRuns(w, runs = []) {
  if (!runs.length) return;
  w.i32(M.runs); w.i32(runs.length);
  for (const run of runs) {
    let f = 0; ['bold', 'italic', 'underline', 'strikethrough'].forEach((k, i) => { if (run[k] != null) f |= (1 << (2 * i)) | (run[k] ? 2 << (2 * i) : 0); });
    w.i32(run.start); w.i32(run.end); w.u8(f); w.bool(run.color != null); w.i32(run.color ?? 0); w.f32(run.size ?? 0);
  }
  const each = (mark, key, write) => { const have = runs.map((run, i) => [i, run[key]]).filter((x) => x[1] != null); if (!have.length) return; w.i32(mark); w.i32(have.length); for (const [i, v] of have) { w.i32(i); write(v); } w.i32(0); };
  each(M.runLinks, 'link', (v) => w.text(v)); each(M.runFonts, 'font', (v) => w.text(v)); each(M.runScripts, 'script', (v) => w.u8(v === 'super' ? 1 : 2));
}

function readCrop(r) {
  const [left, top, right, bottom] = [r.f32(), r.f32(), r.f32(), r.f32()], shape = CROP_SHAPES[r.u8()]; check(shape, 'Invalid crop.');
  const crop = { left, top, right, bottom, shape, cornerRadius: 0, outline: [] };
  if (r.mark(M.mask)) { crop.cornerRadius = r.f32(); crop.outline = outline(r, r.i32()); }
  return crop;
}

/** The payload of one object: what it is, its points and its looks. */
export function decodePayload(bytes) {
  const o = { locked: false, layerId: '', groupId: null, link: null };
  // The object's own link stands at the very end, found from the back.
  if (bytes.length >= 8) {
    const foot = new Reader(bytes, bytes.length - 8), size = foot.i32();
    if (foot.mark(M.link) && size >= 1 && size <= 8192 && size <= bytes.length - 8) o.link = utf8.decode(bytes.subarray(bytes.length - 8 - size, bytes.length - 8));
  }
  const r = new Reader(bytes); o.format = r.i32();
  check(o.format >= 1 && o.format <= 6, `Unknown object format ${o.format}.`);
  const count = r.i32(); check(count >= 1 && count <= LIMITS.points && count <= bytes.length / 5, 'Invalid point count.');
  o.points = readPoints(r, o.format, count);
  if (o.format >= 2 && o.format <= 5) check(count === 2, 'A box has two points.');
  if (o.format === 2) o.shape = { type: r.str(), lineStyle: r.str(), fill: r.bool() ? r.i32() : null, startArrow: r.bool(), endArrow: r.bool(), showAxes: r.left > 0 ? r.bool() : false, params: r.left > 0 ? r.str() : '' };
  if (o.format === 3) o.image = { asset: r.str(), rotation: r.f32(), order: r.i64(), opacity: 1, flipX: false, flipY: false, filter: 0, crop: null, formula: null, erase: [], before: null, graph: null };
  if (o.format === 4) {
    o.text = { text: r.text(), font: r.str(), size: r.f32(), weight: r.i32(), italic: r.bool(), color: r.i32(), align: r.str(), background: r.bool() ? r.i32() : null,
      rotation: r.f32(), order: r.i64(), modifiedAt: r.i64(), underline: false, strikethrough: false, customFont: null, sticky: false, stickyStyle: 0, heading: 0, folded: false, table: false, runs: [] };
  }
  if (o.format === 5) { const v = { asset: r.str(), rotation: r.f32(), opacity: r.f32() }, tint = r.i32(); v.tint = r.bool() ? tint : null; v.order = r.i64(); o.vector = v; }
  if (r.left < 5 || !r.mark(M.common)) return o;
  o.locked = r.bool(); if (r.left > 0) o.layerId = r.str();
  if (r.left < 6 || !r.mark(M.group)) return o;
  o.groupId = r.str() || null;
  if (o.text && r.left >= 6 && r.mark(M.textStyle)) {
    const t = o.text; t.underline = r.bool(); t.strikethrough = r.bool();
    if (r.left >= 8 && r.mark(M.textExtra)) { t.customFont = r.str() || null; t.sticky = r.bool(); const p = r.u8(); t.heading = p & 3; t.stickyStyle = (p >> 2) & 15; t.table = (p & 64) !== 0; t.folded = r.bool(); }
    t.runs = readRuns(r);
  }
  if (o.image && r.left >= 10 && r.mark(M.image)) {
    const p = o.image; p.opacity = r.f32(); p.flipX = r.bool(); p.flipY = r.bool();
    if (r.mark(M.formula)) p.formula = { latex: r.text(), size: r.u8(), color: r.u8() };
    if (r.mark(M.filter)) p.filter = r.u8();
    if (r.mark(M.crop)) p.crop = readCrop(r);
    if (r.mark(M.erase)) p.erase = Array.from({ length: r.i32() }, () => { const radius = r.f32(), aspect = r.f32(); return { radius, aspect, points: outline(r, r.i32()) }; });
    if (r.mark(M.frame)) {
      const b = { x: r.f32(), y: r.f32(), width: r.f32(), height: r.f32(), rotation: r.f32(), order: r.i64() }, c = [r.f32(), r.f32(), r.f32(), r.f32(), r.f32()];
      b.crop = { left: c[0], top: c[1], right: c[2], bottom: c[3], cornerRadius: c[4], shape: CROP_SHAPES[r.u8()] }; b.crop.outline = outline(r, r.i32()); p.before = b;
    }
    // What a graph was drawn from, as JSON text. The asset is its picture.
    if (r.mark(M.graph)) { const size = r.i32(); check(size >= 1 && size <= GRAPH_BYTES, 'Invalid graph.'); p.graph = utf8.decode(r.take(size)); }
  }
  return o;
}

/** The other way round. Pen ink is always written in format 1, which every version of the app reads. */
export function encodePayload(o) {
  const w = new Writer(), format = o.vector ? 5 : o.text ? 4 : o.image ? 3 : o.shape ? 2 : 1;
  check(o.points.length >= 1 && (format === 1 || o.points.length === 2), 'A box has two points, a stroke at least one.');
  w.i32(format); w.i32(o.points.length);
  for (const p of o.points) { w.f32(p.x); w.f32(p.y); w.f32(p.pressure ?? 1); w.i64(p.time ?? 0); w.bool(p.tilt != null); if (p.tilt != null) w.f32(p.tilt); }
  const color = (c) => { w.bool(c != null); if (c != null) w.i32(c); };
  if (format === 2) { const s = o.shape; w.str(s.type); w.str(s.lineStyle ?? 'Solid'); color(s.fill); w.bool(s.startArrow); w.bool(s.endArrow); w.bool(s.showAxes); w.str(s.params ?? ''); }
  if (format === 3) { w.str(o.image.asset); w.f32(o.image.rotation ?? 0); w.i64(o.image.order ?? 0); }
  if (format === 4) {
    const t = o.text; w.text(t.text); w.str(t.font ?? 'Sans'); w.f32(t.size ?? 18); w.i32(t.weight ?? 400); w.bool(t.italic); w.i32(t.color ?? BLACK); w.str(t.align ?? 'Left'); color(t.background);
    w.f32(t.rotation ?? 0); w.i64(t.order ?? 0); w.i64(t.modifiedAt ?? 0);
  }
  if (format === 5) { const v = o.vector; w.str(v.asset); w.f32(v.rotation ?? 0); w.f32(v.opacity ?? 1); w.i32(v.tint ?? 0); w.bool(v.tint != null); w.i64(v.order ?? 0); }
  w.i32(M.common); w.bool(o.locked); w.str(o.layerId ?? ''); w.i32(M.group); w.str(o.groupId ?? '');
  if (format === 4) {
    const t = o.text; w.i32(M.textStyle); w.bool(t.underline); w.bool(t.strikethrough);
    if (t.customFont || t.sticky || t.heading || t.table) { w.i32(M.textExtra); w.str(t.customFont ?? ''); w.bool(t.sticky); w.u8((t.heading ?? 0) | ((t.stickyStyle ?? 0) << 2) | (t.table ? 64 : 0)); w.bool(t.folded); }
    writeRuns(w, t.runs);
  }
  if (format === 3) {
    const p = o.image, points = (list) => { w.i32(list.length); for (const q of list) { w.f32(q.x); w.f32(q.y); } };
    w.i32(M.image); w.f32(p.opacity ?? 1); w.bool(p.flipX); w.bool(p.flipY);
    if (p.formula) { w.i32(M.formula); w.text(p.formula.latex); w.u8(p.formula.size ?? 0); w.u8(p.formula.color ?? 0); }
    if (p.filter) { w.i32(M.filter); w.u8(p.filter); }
    if (p.crop) { const c = p.crop; w.i32(M.crop); [c.left, c.top, c.right, c.bottom].forEach((v) => w.f32(v)); w.u8(CROP_SHAPES.indexOf(c.shape)); if (c.cornerRadius || c.outline?.length) { w.i32(M.mask); w.f32(c.cornerRadius ?? 0); points(c.outline ?? []); } }
    if (p.erase?.length) { w.i32(M.erase); w.i32(p.erase.length); for (const e of p.erase) { w.f32(e.radius); w.f32(e.aspect); points(e.points); } }
    if (p.before) { const b = p.before, c = b.crop; w.i32(M.frame); [b.x, b.y, b.width, b.height, b.rotation].forEach((v) => w.f32(v)); w.i64(b.order); [c.left, c.top, c.right, c.bottom, c.cornerRadius].forEach((v) => w.f32(v)); w.u8(CROP_SHAPES.indexOf(c.shape)); points(c.outline); }
    if (p.graph) { const b = encoder.encode(p.graph); check(b.length <= GRAPH_BYTES, 'A graph holds at most 65536 bytes.'); w.i32(M.graph); w.i32(b.length); w.raw(b); }
  }
  if (o.link) { const b = encoder.encode(o.link); check(b.length <= 8192, 'A link holds at most 8192 bytes.'); w.raw(b); w.i32(b.length); w.i32(M.link); }
  return w.done();
}

/** The bytes an object was read from. Spreading or copying an object keeps them. */
const RAW = Symbol('raw');
const KINDS = ['shape', 'text', 'image', 'vector'];
/** True when nothing inside the payload was changed since it was read, so its own bytes can be written again. */
const untouched = (o) => { if (!o[RAW]) return false; const was = decodePayload(o[RAW]); return KINDS.every((k) => !o[k] === !was[k]) && Object.keys(was).every((k) => JSON.stringify(o[k]) === JSON.stringify(was[k])); };

/** `strokes/<page id>.bin`. An object that cannot be read keeps its bytes in [payload] and says why in [error]; the rest still opens. */
export function decodeStrokes(bytes) {
  const r = new Reader(bytes), count = r.i32(); check(count >= 0 && count <= LIMITS.strokes, 'Invalid object count.');
  const out = [];
  for (let i = 0; i < count; i++) {
    const id = r.str(), tool = r.str(), color = r.i32(), width = r.f32(), size = r.i32(); check(size >= 0 && size <= LIMITS.strokeBytes, 'Invalid object size.');
    const payload = r.take(size), createdAt = r.i64(), head = { id, tool, color, width, createdAt };
    try { out.push({ ...head, ...decodePayload(payload), [RAW]: payload }); } catch (e) { out.push({ ...head, payload: payload.slice(), error: e.message }); }
  }
  return out;
}
/** Objects nobody changed keep their bytes exactly, with anything in them this library does not know. */
export function encodeStrokes(objects) {
  const w = new Writer(); w.i32(objects.length);
  for (const o of objects) { const b = o.error ? o.payload : untouched(o) ? o[RAW] : encodePayload(o); w.str(o.id); w.str(o.tool); w.i32(o.color); w.f32(o.width); w.i32(b.length); w.raw(b); w.i64(o.createdAt); }
  return w.done();
}

// ---------------------------------------------------------------- the package

/** Opens a file. Throws JodnotesError when it is not one, or is from a newer format. */
export async function readJodnotes(bytes, { mostBytes = 2 ** 31 } = {}) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const files = await unzip(bytes, mostBytes);
  const json = (name) => { check(files.has(name), `${name} is missing.`); try { return JSON.parse(utf8.decode(files.get(name))); } catch { throw new JodnotesError(`${name} is not valid JSON.`); } };
  const manifest = json('manifest.json'), document = json('document.json');
  check((manifest.formatVersion ?? 1) >= 1 && (manifest.formatVersion ?? 1) <= FORMAT_VERSION, `Format ${manifest.formatVersion} is newer than this reader.`);
  check(Array.isArray(document.pages) && document.pages.length > 0, 'The document has no pages.');
  const pages = [...document.pages].sort((a, b) => a.pageIndex - b.pageIndex)
    .map((page) => { const ink = files.get(`strokes/${page.id}.bin`); return { ...page, objects: ink ? decodeStrokes(ink) : [], layers: decodeLayers(page) }; });
  return { manifest, document, pages, files };
}

/**
 * Makes a file from { title, pages: [{ objects, … }], files }. Everything left out gets a sensible value. [files] is a Map or an object of extra entries,
 * for example `assets/<sha256>.image` (see [addPicture]).
 */
export async function writeJodnotes({ manifest = {}, document = {}, title, pages, files = {}, now = Date.now() }) {
  check(pages?.length > 0, 'A document needs at least one page.');
  const name = title ?? document.name ?? manifest.title ?? 'Untitled';
  const own = pages.map(({ objects, layers, ...page }, i) => ({
    id: uuid(), templateType: 'Blank', orientation: 'Portrait', createdAt: now, paperColor: 'White', lineSpacing: 32, lineWidth: 1, lineColor: 0,
    pdfPageIndex: null, pdfWidth: 595.2756, pdfHeight: 841.8898, rotationDegrees: 0, customPaperColor: null, layersData: null, ...page, pageIndex: i,
  }));
  const entries = new Map();
  const put = (n, v) => entries.set(n, typeof v === 'string' ? encoder.encode(v) : v);
  put('manifest.json', JSON.stringify({ appVersion: 1, documentId: uuid(), documentType: 'NOTEBOOK', createdAt: now, ...manifest, formatVersion: FORMAT_VERSION, title: name, exportedAt: now }, null, 2));
  put('document.json', JSON.stringify({ coverType: 'None', templateType: own[0].templateType, orientation: own[0].orientation, tags: [], lastViewedPageId: null, bookmarkedPageIds: [], outline: [], ...document, name, pageCount: own.length, pages: own }, null, 2));
  own.forEach((page, i) => put(`strokes/${page.id}.bin`, encodeStrokes((pages[i].objects ?? []).map((o) => (o[RAW] || o.error || o.layerId ? o : { ...o, layerId: `${page.id}:notes` })))));
  for (const [n, v] of files instanceof Map ? files : Object.entries(files)) if (!entries.has(n) && !n.startsWith('strokes/')) put(n, v);
  return zip(entries);
}

const BLACK = 0xff000000 | 0;
export const uuid = () => globalThis.crypto.randomUUID();
/** '#rrggbb' or '#aarrggbb' to the signed 32-bit ARGB number the format uses */
export const argb = (hex) => { const h = hex.replace('#', ''); return parseInt(h.length === 6 ? `ff${h}` : h, 16) | 0; };

/** A pen stroke through [points] (x and y in page units, pressure 0 to 1). */
export const stroke = (points, { color = BLACK, width = 2, tool = 'Pen_Ball', at = Date.now() } = {}) =>
  ({ id: uuid(), tool, color, width, createdAt: at, points: points.map((p, i) => ({ x: p.x, y: p.y, pressure: p.pressure ?? 0.5, time: p.time ?? at + i * 8, tilt: p.tilt ?? null })) });
const box = (x, y, width, height, at) => [{ x, y, pressure: 1, time: at, tilt: null }, { x: x + width, y: y + height, pressure: 1, time: at, tilt: null }];
export const textBox = (text, x, y, width, height, { at = Date.now(), ...look } = {}) =>
  ({ id: uuid(), tool: 'TEXT', color: look.color ?? BLACK, width: 0, createdAt: at, points: box(x, y, width, height, at), text: { text, font: 'Sans', size: 18, order: at, modifiedAt: at, ...look } });
export const shape = (type, x, y, width, height, { at = Date.now(), color = BLACK, line = 2, ...look } = {}) =>
  ({ id: uuid(), tool: 'SHAPE', color, width: line, createdAt: at, points: box(x, y, width, height, at), shape: { type, ...look } });
/** Adds a PNG, JPEG or WebP to [files] and returns the object that shows it. */
export async function addPicture(files, bytes, x, y, width, height, { at = Date.now(), ...look } = {}) {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map((b) => b.toString(16).padStart(2, '0')).join(''), asset = `${hash}.image`;
  files[`assets/${asset}`] = bytes;
  return { id: uuid(), tool: 'IMAGE', color: 0, width: 0, createdAt: at, points: box(x, y, width, height, at), image: { asset, order: at, ...look } };
}

/** A page's size in page units (1/72 inch), as it is seen. */
export function pageSize(page) {
  const wide = page.orientation === 'Landscape', ok = (v) => Number.isFinite(v) && v >= 1;
  let w = page.pdfWidth ?? (wide ? 1120 : 840), h = page.pdfHeight ?? (wide ? 840 : 1120);
  if (!ok(w) || !ok(h)) [w, h] = [612, 792];
  return (page.rotationDegrees ?? 0) % 180 ? { width: h, height: w } : { width: w, height: h };
}

export function decodeLayers(page) {
  const usual = ['Background', 'Notes', 'Objects'].map((name) => ({ id: `${page.id}:${name.toLowerCase()}`, name, visible: true, locked: false, opacity: 1 }));
  const parts = (page.layersData ?? '').split(';');
  if (parts[0] !== 'v1' || parts.length < 3) return usual;
  try {
    return parts.slice(2).map((s) => { const f = s.split(','); return { id: f[0], name: utf8.decode(Uint8Array.from(atob(f[1].replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))), visible: f[2] === '1', locked: f[3] === '1', opacity: Number(f[4]), z: Number(f[5]) }; })
      .sort((a, b) => a.z - b.z);
  } catch { return usual; }
}

/** The cells of a table object (a text object whose [table] is true). */
export function decodeTable(text) {
  const SEP = '\u001f', lines = text.split('\n'); check(lines[0] === 'JTBL1' && lines.length >= 5, 'Not a table.');
  const plain = (s) => s.replace(/\\(.)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : c)), numbers = (s) => s.split(',').map(Number);
  const columns = numbers(lines[2]), rows = numbers(lines[3]);
  const cells = lines.slice(4, 4 + rows.length).map((l) => l.split(SEP).map((c) => { const i = c.indexOf('\t'); return { fill: Number(c.slice(0, i)), text: plain(c.slice(i + 1)) }; }));
  return { header: lines[1] !== 'h0', columns, rows, cells };
}
export const encodeTable = (rows, { header = true, rowHeight = 44 } = {}) => {
  const n = rows[0].length, safe = (s) => String(s).replace(/[\r\u001f]/g, '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\t/g, '\\t');
  return ['JTBL1', header ? 'h1' : 'h0', Array(n).fill(1 / n).join(','), rows.map(() => rowHeight).join(','), ...rows.map((r) => r.map((c) => `0\t${safe(c)}`).join('\u001f')), ''].join('\n');
};

/** The order objects are painted in, first at the bottom (SPEC.md, "Stacking"): by moment, except that highlighter lies under all ink, shapes and text. */
export function paintOrder(objects) {
  const when = (o) => (o.text ?? o.image ?? o.vector)?.order || o.createdAt, picture = (o) => !!(o.image || o.vector), apart = (a, b) => a.l > b.r || b.l > a.r || a.t > b.b || b.t > a.b;
  const list = objects.filter((o) => !o.error).map((o, i) => [o, i]).sort((a, b) => when(a[0]) - when(b[0]) || a[1] - b[1]).map((x) => x[0]);
  const first = [], after = new Map(), boxes = new Map(), box = (o) => boxes.get(o) ?? boxes.set(o, bounds(o)).get(o);
  const add = (map, key, o) => map.set(key, [...(map.get(key) ?? []), o]), raised = new Map();
  list.forEach((o, i) => {
    if (!isHighlighter(o)) return;
    let k = i - 1; while (k >= 0 && !(picture(list[k]) && !apart(box(o), box(list[k])))) k--;
    if (k < 0) { first.push(o); return; }
    add(after, list[k], o);
    // Ink older than that picture, crossed by the highlighter and covered by no picture, comes up over the highlighter with it.
    for (let p = 0; p < k; p++) {
      const ink = list[p]; if (picture(ink) || isHighlighter(ink) || raised.get(ink) >= k || apart(box(o), box(ink))) continue;
      if (!list.slice(p + 1, k + 1).some((c) => picture(c) && !apart(box(c), box(ink)))) raised.set(ink, k);
    }
  });
  const out = [...first];
  list.forEach((o, i) => { if (isHighlighter(o) || raised.has(o)) return; out.push(o); if (picture(o)) { out.push(...(after.get(o) ?? [])); list.forEach((q) => { if (raised.get(q) === i) out.push(q); }); } });
  return out;
}
/** The upright box an object can reach: { l, t, r, b }. A turned box is taken as the circle round it. */
export function bounds(o) {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity; for (const p of o.points) { l = Math.min(l, p.x); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y); }
  if ((o.image ?? o.vector)?.rotation || o.shape?.params) { const x = (l + r) / 2, y = (t + b) / 2, h = Math.hypot(r - l, b - t) / 2; l = x - h; r = x + h; t = y - h; b = y + h; }
  const pad = o.width / 2; return { l: l - pad, t: t - pad, r: r + pad, b: b + pad };
}
export const isHighlighter = (o) => {
  if (o.image || o.text || o.vector) return false; const alpha = o.color >>> 24;
  return o.tool.startsWith('HIGHLIGHTER') || (!!o.shape && ((alpha > 0 && alpha < 160) || (o.shape.params ?? '').split(';').includes('hl=1')));
};

// ---------------------------------------------------------------- zip

const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc32 = (b) => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
/** Stops as soon as more than [most] bytes come out, so a small file cannot unpack into a huge one. */
async function through(bytes, stream, most = Infinity) {
  const parts = []; let size = 0; const from = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  try { for (;;) { const { done, value } = await from.read(); if (done) break; size += value.length; if (size > most) { from.cancel().catch(() => {}); break; } parts.push(value); } } catch { size = -1; }
  check(size >= 0 && size <= most, 'A packed part is damaged.');
  const out = new Uint8Array(size); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out;
}

async function unzip(b, mostBytes) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let e = b.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  check(e >= 0, 'This is not a .jodnotes package (no ZIP directory).');
  const out = new Map(); let at = v.getUint32(e + 16, true), total = 0;
  for (let n = v.getUint16(e + 10, true); n > 0; n--) {
    check(at + 46 <= b.length && v.getUint32(at, true) === 0x02014b50, 'The ZIP directory is damaged.');
    const method = v.getUint16(at + 10, true), crc = v.getUint32(at + 16, true), packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true), nameLength = v.getUint16(at + 28, true), local = v.getUint32(at + 42, true);
    const name = utf8.decode(b.subarray(at + 46, at + 46 + nameLength)); at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    if (name.endsWith('/')) continue;
    check(name && !/^\/|:|\\/.test(name) && !name.split('/').some((p) => p === '..' || p === '.') && !out.has(name), `Unsafe path in the package: ${name}`);
    total += size; check(total <= mostBytes, 'The package is too large.');
    check(packed !== 0xffffffff && size !== 0xffffffff && local + 30 <= b.length, 'ZIP64 packages are not read by this library.');
    const from = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), raw = b.subarray(from, from + packed);
    check(method === 0 || method === 8, `${name} is packed in a way this library does not read.`);
    const data = method === 0 ? raw : await through(raw, new DecompressionStream('deflate-raw'), size);
    check(data.length === size && crc32(data) === crc, `${name} is damaged.`);
    out.set(name, data);
  }
  return out;
}

async function zip(entries) {
  const parts = [], dir = []; let at = 0;
  for (const [name, data] of entries) {
    const n = encoder.encode(name), small = name.startsWith('assets/') || name.startsWith('audio/') ? data : await through(data, new CompressionStream('deflate-raw')), packed = small.length < data.length ? small : data;
    const head = new DataView(new ArrayBuffer(26)); [[0, 20, 2], [2, 0x0800, 2], [4, packed === data ? 0 : 8, 2], [6, 0, 2], [8, 0x21, 2], [10, crc32(data), 4], [14, packed.length, 4], [18, data.length, 4], [22, n.length, 2]].forEach(([p, x, s]) => (s === 2 ? head.setUint16(p, x, true) : head.setUint32(p, x, true)));
    const h = new Uint8Array(head.buffer), c = new Uint8Array(46 + n.length), cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); c.set(h, 6); cv.setUint32(42, at, true); c.set(n, 46);
    parts.push(Uint8Array.of(0x50, 0x4b, 3, 4), h, n, packed); at += 30 + n.length + packed.length; dir.push(c);
  }
  const size = dir.reduce((s, c) => s + c.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, dir.length, true); end.setUint16(10, dir.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Uint8Array(await new Blob([...parts, ...dir, new Uint8Array(end.buffer)]).arrayBuffer());
}
