// Small dependency free SVG charts that follow the theme colours.
import { esc, fmt } from './core.js';

const L10 = v => Math.log10(v);
function scaleFn(lo, hi, a, b, log) { const f = log ? L10 : (v => v); const fl = f(lo), fh = f(hi); return v => a + (b - a) * (f(v) - fl) / ((fh - fl) || 1); }
function ticks(lo, hi, log, n = 5) {
  if (log) { const out = []; for (let k = Math.floor(L10(lo)); k <= Math.ceil(L10(hi)); k++) out.push(10 ** k); return out.filter(v => v >= lo * 0.999 && v <= hi * 1.001); }
  const step = niceStep((hi - lo) / n); const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(10)); return out;
}
function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x)); const m = x / p; return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p; }
const tickLabel = v => v >= 1000 ? fmt(v) : v >= 1 ? fmt(v, v % 1 ? 1 : 0) : String(+v.toPrecision(2));

// points: [{x,y,color,shape:'circle'|'tri'|'x',r,title,href}]
export function scatter({ points, lines = [], xlog = false, ylog = false, xlabel = '', ylabel = '', width = 720, height = 320, xlim, ylim, aria = 'chart' }) {
  const P = { l: 64, r: 16, t: 14, b: 42 };
  const pts = points.filter(p => isFinite(p.x) && isFinite(p.y) && (!xlog || p.x > 0) && (!ylog || p.y > 0));
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  let [x0, x1] = xlim || [Math.min(...xs), Math.max(...xs)]; let [y0, y1] = ylim || [Math.min(...ys), Math.max(...ys)];
  if (!xlog) { const d = (x1 - x0) * 0.05 || 1; x0 -= d; x1 += d; } else { x0 /= 1.3; x1 *= 1.3; }
  if (!ylog) { const d = (y1 - y0) * 0.06 || 1; y0 -= d; y1 += d; } else { y0 /= 1.5; y1 *= 1.5; }
  const X = scaleFn(x0, x1, P.l, width - P.r, xlog), Y = scaleFn(y0, y1, height - P.b, P.t, ylog);
  let s = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(aria)}">`;
  for (const v of ticks(y0, y1, ylog)) s += `<line class="grid" x1="${P.l}" x2="${width - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end">${tickLabel(v)}</text>`;
  for (const v of ticks(x0, x1, xlog)) s += `<text x="${X(v)}" y="${height - P.b + 16}" text-anchor="middle">${tickLabel(v)}</text>`;
  s += `<text x="${(P.l + width - P.r) / 2}" y="${height - 6}" text-anchor="middle">${esc(xlabel)}</text>`;
  s += `<text transform="translate(14 ${(P.t + height - P.b) / 2}) rotate(-90)" text-anchor="middle">${esc(ylabel)}</text>`;
  for (const ln of lines) {
    const d = ln.points.filter(([a, b]) => isFinite(a) && isFinite(b)).map(([a, b], i) => (i ? 'L' : 'M') + X(a).toFixed(1) + ' ' + Y(b).toFixed(1)).join('');
    s += `<path d="${d}" fill="none" stroke="${ln.color || 'var(--sub)'}" stroke-width="${ln.width || 1.4}" ${ln.dash ? `stroke-dasharray="${ln.dash}"` : ''}/>`;
  }
  for (const p of pts) {
    const cx = X(p.x).toFixed(1), cy = Y(p.y).toFixed(1), r = p.r || 3, c = p.color || 'var(--accent)', o = p.opacity ?? 0.7;
    let mark = p.shape === 'tri' ? `<path d="M${cx} ${cy - r - 1}l${r + 1} ${2 * r}h${-2 * r - 2}z" fill="${c}" opacity="${o}"/>`
      : p.shape === 'x' ? `<path d="M${cx - r} ${cy - r}L${+cx + r} ${+cy + r}M${cx - r} ${+cy + r}L${+cx + r} ${cy - r}" stroke="${c}" stroke-width="1.8"/>`
      : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${c}" opacity="${o}"/>`;
    if (p.title) mark = `<g><title>${esc(p.title)}</title>${mark}</g>`;
    if (p.href) mark = `<a href="${p.href}">${mark}</a>`;
    s += mark;
  }
  return s + '</svg>';
}

// rows: [{label, lo, mid, hi, n}], log y
export function bands({ rows, ylabel, width = 720, height = 300, ylog = true, color = 'var(--good)' }) {
  const P = { l: 64, r: 16, t: 14, b: 58 };
  const vals = rows.flatMap(r => [r.lo, r.hi]).filter(v => v > 0);
  let y0 = Math.min(...vals) / 2, y1 = Math.max(...vals) * 2;
  const Y = scaleFn(y0, y1, height - P.b, P.t, ylog), step = (width - P.l - P.r) / rows.length;
  let s = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(ylabel)} by group">`;
  for (const v of ticks(y0, y1, ylog)) s += `<line class="grid" x1="${P.l}" x2="${width - P.r}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${P.l - 6}" y="${Y(v) + 4}" text-anchor="end">${tickLabel(v)}</text>`;
  rows.forEach((r, i) => {
    const x = P.l + step * (i + 0.5);
    if (r.mid > 0) s += `<line x1="${x}" x2="${x}" y1="${Y(Math.max(r.lo, y0))}" y2="${Y(r.hi)}" stroke="${color}" stroke-width="2.4"/><line x1="${x - 7}" x2="${x + 7}" y1="${Y(Math.max(r.lo, y0))}" y2="${Y(Math.max(r.lo, y0))}" stroke="${color}" stroke-width="2"/><line x1="${x - 7}" x2="${x + 7}" y1="${Y(r.hi)}" y2="${Y(r.hi)}" stroke="${color}" stroke-width="2"/><circle cx="${x}" cy="${Y(r.mid)}" r="5.5" fill="${color}"><title>${esc(r.label)}: median ${fmt(r.mid, 3)}</title></circle>`;
    s += `<text x="${x}" y="${height - P.b + 18}" text-anchor="middle">${esc(r.label)}</text><text x="${x}" y="${height - P.b + 33}" text-anchor="middle">${fmt(r.n)}</text>`;
  });
  s += `<text transform="translate(14 ${(P.t + height - P.b) / 2}) rotate(-90)" text-anchor="middle">${esc(ylabel)}</text>`;
  s += `<text x="${(P.l + width - P.r) / 2}" y="${height - 4}" text-anchor="middle">task duration; attempts in each band below its label</text>`;
  return s + '</svg>';
}

// a stacked bar: parts [{v,color,title}]
export function stack(parts) { const t = parts.reduce((a, p) => a + (p.v || 0), 0) || 1; return '<div class="bar">' + parts.map(p => `<i style="width:${(100 * (p.v || 0) / t).toFixed(2)}%;background:${p.color}" title="${esc(p.title || '')}"></i>`).join('') + '</div>'; }

// colour for a heat map cell: value on a log scale between lo and hi
export function heatColor(v, lo, hi) {
  if (v == null || !isFinite(v) || v <= 0) return 'transparent';
  const t = Math.max(0, Math.min(1, (Math.log10(v) - Math.log10(lo)) / ((Math.log10(hi) - Math.log10(lo)) || 1)));
  const hue = 170 - 160 * t;           // teal (low energy) to red (high energy)
  return `hsl(${hue.toFixed(0)} 70% ${(50 - 8 * t).toFixed(0)}%)`;
}
