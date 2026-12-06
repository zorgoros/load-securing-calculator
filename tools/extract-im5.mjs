// Reads the pdftotext -layout text of MSC.1/Circ.1498 and writes IM5 guides A, B, C as JSON.
// Usage: node extract-im5.mjs <im.txt> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';

const [src, out] = process.argv.slice(2);
const lines = readFileSync(src, 'utf8').split('\n');

const MATERIAL = { WEBBING: 'webbing', CHAIN: 'chain', 'STEEL STRAPPING': 'strapping', WIRE: 'wire' };
const METHOD = { 'Top-over': 'topOver', 'Half-loop': 'halfLoop', Straight: 'straight', Spring: 'spring' };
const GUIDE = { 10: 'A', 11: 'B', 12: 'C' };

// Section headers like "11.3 CHAIN      11.3.1 Top-over lashings"
const head = /^(1[012])\.\d+\s+(WEBBING|CHAIN|STEEL STRAPPING|WIRE)\s+1[012]\.\d+\.\d\s+(Top.over|Half-loop|Straight|Spring) lashings/;
const sections = [];
lines.forEach((l, i) => {
  const m = l.replace(/–/g, '-').match(head);
  if (m) sections.push({ i, guide: GUIDE[m[1]], material: MATERIAL[m[2]], method: METHOD[m[3].replace(/.over/, '-over')] });
});
const ends = lines.map((l, i) => (/TAG WASHERS AND NAILS/.test(l) ? i : -1)).filter((i) => i > 3700);

const tok = (s) => s.replace(/no slide/g, 'X').replace(/no tip/g, 'X').trim().split(/\s+/);
const val = (t) => (t === 'X' ? null : Number(t));
const isNum = (t) => /^\d+(\.\d+)?$/.test(t);

const data = {};
sections.forEach((s, k) => {
  const stop = Math.min(sections[k + 1]?.i ?? Infinity, ends.find((e) => e > s.i) ?? Infinity);
  const slide = [], tip = [];
  for (let i = s.i + 1; i < stop; i++) {
    const t = tok(lines[i]);
    if (!t.length || !isNum(t[0]) || !t.slice(1).every((x) => x === 'X' || isNum(x)) || t.length < 2) continue;
    const key = Number(t[0]);
    // friction rows have keys with two decimals 0.00..0.70; tipping rows 0.6..3.0 with one decimal
    if (/^0\.\d\d$/.test(t[0])) slide.push([key, ...t.slice(1).map(val)]);
    else if (/^\d\.\d$/.test(t[0])) tip.push(t.map((x, j) => (j === 0 ? key : x === 'X' ? null : Number(x))));
  }
  ((data[s.guide] ??= {})[s.material] ??= {})[s.method] = shape(s, slide, tip);
});

function shape(s, slide, tip) {
  const cols = { topOver: ['S', 'F', 'B'], halfLoop: ['S'], straight: ['S', 'F', 'B'], spring: ['F', 'B'] }[s.method];
  const where = `${s.guide}/${s.material}/${s.method}`;
  if (slide.length !== 15) throw new Error(`${where}: ${slide.length} friction rows`);
  const sl = { mu: slide.map((r) => r[0]) };
  cols.forEach((c, j) => (sl[c] = slide.map((r) => { if (r.length !== cols.length + 1) throw new Error(`${where}: friction row ${r}`); return r[j + 1]; })));
  if (tip.length !== 13) throw new Error(`${where}: ${tip.length} tipping rows`);
  const tp = { ratio: tip.map((r) => r[0]) };
  // tipping row layouts (key, then values; F/B rows repeat the H/L key)
  const layout = {
    topOver: (r) => ({ S: r.slice(1, 6), F: r[7], B: r[8], len: 9, hl: r[6] }),
    halfLoop: (r) => ({ S: r.slice(1, 6), len: 6 }),
    straight: (r) => ({ S: r[1], F: r[3], B: r[4], len: 5, hl: r[2] }),
    spring: (r) => ({ F: r[1], B: r[2], len: 3 }),
  }[s.method];
  const rows = tip.map((r) => {
    const o = layout(r);
    if (r.length !== o.len || (o.hl !== undefined && o.hl !== r[0])) throw new Error(`${where}: tipping row ${JSON.stringify(r)}`);
    return o;
  });
  for (const c of ['S', 'F', 'B']) if (rows[0][c] !== undefined) tp[c] = rows.map((o) => o[c]);
  return { slide: sl, tip: tp };
}

writeFileSync(out, JSON.stringify(data));
console.log(Object.entries(data).map(([g, m]) => `${g}: ${Object.entries(m).map(([k, v]) => `${k}(${Object.keys(v).join(',')})`).join(' ')}`).join('\n'));
