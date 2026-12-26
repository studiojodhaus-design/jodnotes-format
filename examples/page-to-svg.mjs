// Draws one page as SVG. A plain look: enough to read it. It draws the common shapes; any other shape is shown as its box with its name.
import { pageSize, paintOrder, bounds, isHighlighter, decodeTable } from '../lib/jodnotes.mjs';

const PAPER = { White: '#ffffff', WarmWhite: '#fffdf8', Ivory: '#fdfbf7', Cream: '#faf7f0', SoftBeige: '#f4ede2', Kraft: '#eadbce', YellowPad: '#fff9c4', EyeCareGreen: '#ebf5ee', PastelBlue: '#ebf3fa', PastelRose: '#fdf0f2', LightGray: '#eceae4', DarkSlate: '#2b2f38', Dark: '#242321', Black: '#121212' };
const FONT = { Serif: 'serif', Sans: 'sans-serif', Monospace: 'monospace', Condensed: 'sans-serif', SerifMono: 'monospace', Casual: 'cursive', Cursive: 'cursive', SmallCaps: 'sans-serif', Light: 'sans-serif', Medium: 'sans-serif' };
const n = (v) => { const x = Number(v); return Number.isFinite(x) ? Number(x.toFixed(2)) : 0; }, esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const rgb = (c) => `#${(c & 0xffffff).toString(16).padStart(6, '0')}`, alpha = (c) => n((c >>> 24) / 255);
const params = (s = '') => Object.fromEntries(s.split(';').map((p) => p.split('=')).filter((p) => p.length === 2));

function ink(o) {
  const p = o.points, pen = `stroke="${rgb(o.color)}" stroke-linecap="${isHighlighter(o) ? 'butt' : 'round'}" stroke-linejoin="round" fill="none"`;
  if (p.length === 1) return `<circle cx="${n(p[0].x)}" cy="${n(p[0].y)}" r="${n(o.width / 2)}" fill="${rgb(o.color)}"/>`;
  if (isHighlighter(o) || /_(Ball|Monoline)/.test(o.tool)) return `<path d="M${p.map((q) => `${n(q.x)} ${n(q.y)}`).join('L')}" stroke-width="${n(o.width)}" ${pen}/>`;
  // Other pens get wider with pressure.
  return `<g ${pen}>${p.slice(1).map((q, i) => `<path d="M${n(p[i].x)} ${n(p[i].y)}L${n(q.x)} ${n(q.y)}" stroke-width="${n(o.width * (0.4 + 0.9 * (p[i].pressure + q.pressure) / 2))}"/>`).join('')}</g>`;
}

function shape(o) {
  const [a, b] = o.points, s = o.shape, p = params(s.params), x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y), cx = x + w / 2, cy = y + h / 2;
  const at = (...q) => `<path d="M${q.map(([u, v]) => `${n(x + u * w)} ${n(y + v * h)}`).join('L')}Z"/>`, line = (from, to) => `<path d="M${n(from.x)} ${n(from.y)}L${n(to.x)} ${n(to.y)}"/>`;
  const tip = (from, to) => { const t = Math.atan2(to.y - from.y, to.x - from.x), r = 8 + o.width * 2; return `<path d="M${[-0.45, 0, 0.45].map((d) => (d ? `${n(to.x - r * Math.cos(t + d))} ${n(to.y - r * Math.sin(t + d))}` : `${n(to.x)} ${n(to.y)}`)).join('L')}"/>`; };
  const open = ['Line', 'Arrow', 'DoubleArrow'].includes(s.type);
  let d;
  if (open) d = line(a, b) + (s.type !== 'Line' || s.endArrow ? tip(a, b) : '') + (s.type === 'DoubleArrow' || s.startArrow ? tip(b, a) : '');
  else if (s.type === 'Ellipse') d = `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(w / 2)}" ry="${n(h / 2)}"/>`;
  else if (['Rectangle', 'RoundedRectangle', 'Capsule'].includes(s.type)) d = `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${s.type === 'Capsule' ? n(Math.min(w, h) / 2) : s.type === 'RoundedRectangle' ? n(Math.min(w, h) * (p.round ?? 0.12)) : 0}"/>`;
  else if (s.type === 'Triangle') d = at([Number(p.apex ?? 0.5), 0], [1, 1], [0, 1]);
  else if (s.type === 'Diamond') d = at([0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]);
  else d = `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" stroke-dasharray="4 4"/><text x="${n(cx)}" y="${n(cy)}" font-size="12" font-family="sans-serif" text-anchor="middle" stroke="none" fill="${rgb(o.color)}">${esc(s.type)}</text>`;
  const dash = s.lineStyle === 'Solid' ? '' : s.lineStyle === 'Dotted' ? ` stroke-dasharray="0.01 ${n(o.width * 2.5)}"` : ` stroke-dasharray="${n(o.width * 4)} ${n(o.width * 3)}"`;
  return `<g transform="rotate(${n(p.rot ?? 0)} ${n(cx)} ${n(cy)})" stroke="${rgb(o.color)}" stroke-width="${n(o.width)}" stroke-linecap="round" stroke-linejoin="round" fill="${s.fill == null || open ? 'none' : rgb(s.fill)}" fill-opacity="${s.fill == null ? 1 : alpha(s.fill)}"${dash}>${d}</g>`;
}

const css = (t) => `font:${t.italic ? 'italic ' : ''}${n(t.weight)} ${n(t.size)}px/1.15 ${FONT[t.font] ?? 'sans-serif'};color:${rgb(t.color)};text-align:${{ Center: 'center', Right: 'right' }[t.align] ?? 'left'};text-decoration:${t.underline ? 'underline ' : ''}${t.strikethrough ? 'line-through' : ''}`;
function words(t) {
  let at = 0, out = '';
  for (const r of [...t.runs].sort((a, b) => a.start - b.start)) {
    const s = [r.bold != null && `font-weight:${r.bold ? 700 : 400}`, r.italic != null && `font-style:${r.italic ? 'italic' : 'normal'}`, r.color != null && `color:${rgb(r.color)}`, r.size && `font-size:${n(r.size)}px`,
      r.underline && 'text-decoration:underline', r.strikethrough && 'text-decoration:line-through', r.script && `font-size:.65em;vertical-align:${r.script === 'sub' ? 'sub' : 'super'}`].filter(Boolean).join(';');
    out += esc(t.text.slice(at, r.start)) + `<span style="${s}">${esc(t.text.slice(r.start, r.end))}</span>`; at = r.end;
  }
  return out + esc(t.text.slice(at));
}
function text(o) {
  const [a, b] = o.points, t = o.text, w = b.x - a.x, h = b.y - a.y; let inside;
  if (t.table) {
    const { columns, rows, cells } = decodeTable(t.text);
    inside = `<table style="border-collapse:collapse;width:100%;table-layout:fixed">${cells.map((r, i) => `<tr style="height:${n(rows[i])}px">${r.map((c, k) => `<td style="border:1px solid #9aa0a6;padding:4px;width:${n(columns[k] * 100)}%${c.fill ? `;background:${rgb(c.fill)}` : ''}">${esc(c.text)}</td>`).join('')}</tr>`).join('')}</table>`;
  } else inside = words(t);
  const back = t.background == null ? '' : `;background:${rgb(t.background)}`;
  return `<foreignObject x="${n(a.x)}" y="${n(a.y)}" width="${n(w)}" height="${n(h)}" transform="rotate(${n(t.rotation)} ${n(a.x + w / 2)} ${n(a.y + h / 2)})"><div xmlns="http://www.w3.org/1999/xhtml" style="${css(t)};white-space:pre-wrap;overflow-wrap:break-word${back}${t.sticky ? ';padding:12px;box-sizing:border-box;height:100%' : ''}">${inside}</div></foreignObject>`;
}

const MIME = (b) => (b[0] === 0x89 ? 'image/png' : b[0] === 0xff ? 'image/jpeg' : 'image/webp');
function picture(o, files) {
  const v = o.vector, i = o.image ?? v, bytes = files.get(v ? `vectors/${i.asset}` : `assets/${i.asset}`); if (!bytes) return '';
  const [a, b] = o.points, w = b.x - a.x, h = b.y - a.y, c = i.crop ?? { left: 0, top: 0, right: 1, bottom: 1 }, W = w / (c.right - c.left), H = h / (c.bottom - c.top);
  const clip = c.shape === 'Ellipse' ? `oval${[a.x, a.y, w, h].map((v) => Math.round(n(v) * 100)).join('_')}` : '';
  const data = btoa(Array.from(bytes, (x) => String.fromCharCode(x)).join(''));
  return `<g transform="translate(${n(a.x + w / 2)} ${n(a.y + h / 2)}) rotate(${n(i.rotation)}) scale(${i.flipX ? -1 : 1} ${i.flipY ? -1 : 1})" opacity="${n(i.opacity)}"${clip ? ` clip-path="url(#${clip})"` : ''}>${clip ? `<clipPath id="${clip}"><ellipse rx="${n(w / 2)}" ry="${n(h / 2)}"/></clipPath>` : ''}<svg x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" overflow="hidden"><image x="${n(-c.left * W)}" y="${n(-c.top * H)}" width="${n(W)}" height="${n(H)}" preserveAspectRatio="none" href="data:${v ? 'image/svg+xml' : MIME(bytes)};base64,${data}"/></svg></g>`;
}

function template(page, w, h) {
  const gap = Math.max(6, Number(page.lineSpacing) || 32), out = [], line = (x1, y1, x2, y2) => out.push(`M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}`);
  if (page.pdfPageIndex != null || !['Ruled', 'Grid', 'Dotted'].includes(page.templateType)) return '';
  if (page.templateType === 'Dotted') { for (let y = gap; y < h; y += gap) for (let x = gap; x < w; x += gap) out.push(`M${n(x)} ${n(y)}h.01`); return `<path d="${out.join('')}" stroke="#b9bdc4" stroke-width="1.6" stroke-linecap="round"/>`; }
  for (let y = gap; y < h; y += gap) line(0, y, w, y);
  if (page.templateType === 'Grid') for (let x = gap; x < w; x += gap) line(x, 0, x, h);
  return `<path d="${out.join('')}" stroke="#d5d9df" stroke-width="${n(page.lineWidth ?? 1)}"/>`;
}

export function pageToSvg(page, files) {
  // An endless canvas is shown where its objects are.
  let { width, height } = pageSize(page), x = 0, y = 0;
  if (Math.max(width, height) >= 50000) {
    const all = page.objects.filter((o) => !o.error).map(bounds); if (!all.length) all.push({ l: 31500, t: 31500, r: 32500, b: 32500 });
    x = Math.min(...all.map((b) => b.l)) - 40; y = Math.min(...all.map((b) => b.t)) - 40; width = Math.max(...all.map((b) => b.r)) + 40 - x; height = Math.max(...all.map((b) => b.b)) + 40 - y;
  }
  const hidden = new Set(page.layers.filter((l) => !l.visible).map((l) => l.id));
  const paper = page.customPaperColor != null ? rgb(Number(page.customPaperColor)) : PAPER[page.paperColor ?? 'Cream'] ?? '#ffffff';
  const body = paintOrder(page.objects).filter((o) => !hidden.has(o.layerId)).map((o) => {
    const one = o.text ? text(o) : o.image || o.vector ? picture(o, files) : o.shape ? shape(o) : ink(o);
    return !o.text && !o.image && !o.vector && alpha(o.color) < 1 ? `<g opacity="${alpha(o.color)}">${one}</g>` : one;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${n(width)}" height="${n(height)}" viewBox="${n(x)} ${n(y)} ${n(width)} ${n(height)}"><rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" fill="${paper}"/>${x || y ? '' : template(page, width, height)}${body.join('\n')}</svg>`;
}
