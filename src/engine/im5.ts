// Number of lashings from the IM5 Quick Lashing Guides (MSC.1/Circ.1498, chapters 6, 7, 10 to 12).
// The tables in im5-tables.json were parsed from the circular by a script and checked: every column
// rises with friction and falls with the height ratio, and printed values are spot-checked in the tests.
import tables from './im5-tables.json' with { type: 'json' };
import type { Dir, Leg } from './ctu.ts';

export type Guide = 'A' | 'B' | 'C';
export type Material = 'webbing' | 'chain' | 'strapping' | 'wire';
export type Method = 'topOver' | 'halfLoop' | 'straight' | 'spring';

type Col = (number | null)[];
type Table = { slide: { mu: number[]; S?: Col; F?: Col; B?: Col }; tip: { ratio: number[]; S?: Col | Col[]; F?: Col; B?: Col } };
const TABLES = tables as unknown as Record<Guide, Partial<Record<Material, Record<Method, Table>>>>;

/** The lashing each table was printed for, daN (IM5 10.2, 11.3 to 11.5). */
export const REFERENCE: Record<Material, { msl: number; pretension: number }> = {
  webbing: { msl: 2000, pretension: 400 },
  chain: { msl: 5000, pretension: 1000 },
  strapping: { msl: 1700, pretension: 240 },
  wire: { msl: 9100, pretension: 1000 },
};

/**
 * Each guide covers road, combined rail and one sea area. The strictest sea area on the journey picks the guide.
 * Guide A prints webbing only; for other materials guide B is used, which is equal or stricter in every direction.
 */
export function guideFor(legs: Leg[], material: Material): { guide: Guide; substituted: boolean } {
  const guide: Guide = legs.includes('seaC') ? 'C' : legs.includes('seaB') ? 'B' : 'A';
  if (guide === 'A' && !TABLES.A[material]) return { guide: 'B', substituted: true };
  return { guide, substituted: false };
}

/** IM5 6.1: top-over scales with pre-tension, the other methods with MSL. */
export const factor = (method: Method, material: Material, msl: number, pretension: number) =>
  method === 'topOver' ? pretension / REFERENCE[material].pretension : msl / REFERENCE[material].msl;

export interface LashingInput {
  legs: Leg[];
  material: Material;
  method: Method;
  msl: number; // daN
  pretension: number; // daN
  mass: number; // t, the package or section
  mu: number; // friction factor after the surface caps
  height: number; // m
  width: number; // m (B)
  length: number; // m (L)
  rows: number; // 1 to 5 rows across in the section (sideways tipping, top-over and half-loop)
  blocked: Dir[]; // directions already held by blocking or the CTU's walls
  fitted?: { method: Method; count: number }; // lashings of another method already on the cargo, same material and rating
}

export interface DirResult {
  slide: number | null; // tonnes held per lashing (pair for half-loop); null = no slide
  tip: number | null; // null = no tip
  needed: number;
  held?: { slide: number; tip: number }; // tonnes the fitted lashings hold (Infinity: no slide or no tip for them)
  acts?: false; // the chosen method does not act this way; the fitted lashings hold it all
}

export type LashingResult =
  | { ok: true; guide: Guide; substituted: boolean; byDir: Partial<Record<Dir, DirResult>>; uncovered: Dir[]; topOverTotal: number | null; minTopOver: number }
  | { ok: false; error: 'too-tall' | 'rows' | 'input' };

/** IM5: friction rounded down to the table step, height ratio rounded up (IM5 4). */
const rowDown = (keys: number[], v: number) => keys.reduce((k, key, i) => (key <= v + 1e-9 ? i : k), 0);
const rowUp = (keys: number[], v: number) => keys.findIndex((key) => key >= v - 1e-9);

const need = (mass: number, perLashing: number | null) => (mass <= 0 || perLashing === null ? 0 : Math.ceil(mass / perLashing - 1e-9));

/** One table's values for a direction: tonnes held per lashing, null for "no slide" / "no tip", undefined when the method does not act that way. */
function perLashing(t: Table, f: number, d: Dir, mu: number, ratio: number, rows: number) {
  const slideCol = t.slide[d];
  const tipCol = t.tip[d];
  const tipRaw = tipCol === undefined ? undefined : Array.isArray(tipCol[ratio]) ? (tipCol[ratio] as Col)[rows - 1] : (tipCol as Col)[ratio];
  return {
    slide: slideCol === undefined ? undefined : slideCol[mu] === null ? null : slideCol[mu]! * f,
    tip: tipRaw === undefined ? undefined : tipRaw === null ? null : tipRaw * f,
  };
}
// Held by `count` lashings: null per lashing means the method alone keeps any mass from moving.
const heldBy = (count: number, per: number | null | undefined) => (per === undefined || count <= 0 ? 0 : per === null ? Infinity : count * per);

export function lashings(i: LashingInput): LashingResult {
  if (!(i.mass > 0 && i.height > 0 && i.width > 0 && i.length > 0 && i.mu >= 0 && i.msl > 0 && i.pretension > 0)) return { ok: false, error: 'input' };
  if (!Number.isInteger(i.rows) || i.rows < 1 || i.rows > 5) return { ok: false, error: 'rows' };
  const { guide, substituted } = guideFor(i.legs, i.material);
  const t = TABLES[guide][i.material]![i.method];
  const f = factor(i.method, i.material, i.msl, i.pretension);
  const mu = rowDown(t.slide.mu, i.mu);

  // Fitted lashings of another method: each IM5 value is the mass held per lashing (7.1), so the fitted ones take
  // their share off the mass and the chosen method covers the rest. Shortcut: same material and rating for both.
  const fit = i.fitted && i.fitted.count > 0 && i.fitted.method !== i.method ? i.fitted : undefined;
  if (fit && !Number.isInteger(fit.count)) return { ok: false, error: 'input' };
  const tf = fit && TABLES[guide][i.material]![fit.method];
  const ff = fit ? factor(fit.method, i.material, i.msl, i.pretension) : 0;

  const byDir: Partial<Record<Dir, DirResult>> = {};
  const uncovered: Dir[] = [];
  for (const d of ['S', 'F', 'B'] as Dir[]) {
    if (i.blocked.includes(d)) continue;
    const r = rowUp(t.tip.ratio, i.height / (d === 'S' ? i.width : i.length));
    if (r < 0) return { ok: false, error: 'too-tall' };
    const own = perLashing(t, f, d, mu, r, i.rows);
    const other = tf ? perLashing(tf, ff, d, rowDown(tf.slide.mu, i.mu), r, i.rows) : undefined;
    const held = other && { slide: heldBy(fit!.count, other.slide), tip: heldBy(fit!.count, other.tip) };
    const restSlide = Math.max(0, i.mass - (held?.slide ?? 0));
    const restTip = Math.max(0, i.mass - (held?.tip ?? 0));
    if (own.slide === undefined) {
      // the chosen method does not act this way: covered only if the fitted lashings hold it all
      if (restSlide > 0 || (restTip > 0 && other?.tip !== undefined)) uncovered.push(d);
      else if (held) byDir[d] = { slide: null, tip: null, needed: 0, held, acts: false };
      continue;
    }
    const slide = own.slide;
    const tip = own.tip ?? null;
    byDir[d] = { slide, tip, needed: Math.max(need(restSlide, slide), need(restTip, tip)), ...(held && { held }) };
  }
  // IM5 7.3: at least one top-over lashing per 4 t for cargo that is not blocked, against wandering.
  const minTopOver = i.blocked.length === 3 ? 0 : Math.max(fit?.method === 'topOver' ? 0 : 1, Math.ceil(i.mass / 4 - 1e-9) - (fit?.method === 'topOver' ? fit.count : 0));
  const topOverTotal = i.method === 'topOver' ? Math.max(minTopOver, ...Object.values(byDir).map((x) => x.needed)) : null;
  return { ok: true, guide, substituted, byDir, uncovered, topOverTotal, minTopOver };
}
