// SMGS Annex 3, chapter 1, section 11 (Volume 1, as of 1 July 2022): forces on goods in a 1520 mm wagon,
// with the load resting on one wagon. Units as in SMGS: tonnes, tonne-force (tf), kgf per tonne, mm.

/** 11.3.1 friction values, surfaces cleaned of dirt, snow and ice. Others need justification (appendix 2). */
export const SMGS_FRICTION: Record<string, number> = {
  'wood-wood': 0.45,
  'steel-wood': 0.4,
  'steel-steel': 0.3,
  'concrete-wood': 0.55,
  'upright-coils-wood': 0.61,
  'oiled-sheet-wood': 0.21,
  'rubber-wood': 0.5,
  'aluminium-wood': 0.38,
  'lead-zinc-wood': 0.37,
};

export interface SmgsInput {
  cargo: number; // t, the unit being secured (Q гр)
  totalCargo: number; // t, all cargo in the wagon (Q гр о), at most 72
  rigid: boolean; // table 28: bolted, or pushed straight against the wagon's structure
  offset: number; // m, centre of gravity from the wagon's middle, lengthways (l гр)
  base: number; // m, distance between bogie centres (l в)
  mu: number;
  windArea: number; // m², side area standing above the walls or sides
  oneOff: boolean; // n = 1.25 for a one-off scheme (НТУ), 1.0 for schemes in SMGS 3 or local conditions
  tipping?: {
    cg: number; // mm, centre of gravity above the floor or the bearers
    stopLong: number; // mm, height of the lengthways stop
    stopCross: number; // mm, height of the crosswise stop
    edgeLong: number; // mm, from the centre of gravity to the tipping edge, lengthways
    edgeCross: number; // mm, the same crosswise
    windCentre: number; // mm, height of the centre of the wind area
  };
  wire?: WireInput;
}

/** Wire lashings (растяжки) working in one direction, all at the same angles (11.5.2). */
export interface WireInput {
  perDir: number; // lashings working at once in each direction (n рпр = n рп)
  alpha: number; // degrees, lashing to the wagon floor
  betaLong: number; // degrees, the lashing's floor projection to the wagon's long axis; to the cross axis is 90 minus this
  diameter: number; // mm, one of WIRE_DIAMETERS
  attachHeight?: number; // mm, where the lashing is fixed on the cargo, above the floor (h р); only for tipping
  attachLong?: number; // mm, from that point to the tipping edge's plane, lengthways (l прр)
  attachCross?: number; // mm, the same crosswise (b пр)
}

/** Table 32: allowed load in kgf on a wire lashing by wire diameter (mm) and number of strands. */
export const WIRE_DIAMETERS = [4, 4.5, 5, 5.5, 6, 6.3, 6.5, 7, 7.5, 8];
export const TABLE_32: Record<'oneOff' | 'local', Record<2 | 4 | 6 | 8, number[]>> = {
  // upper value: one-off schemes (НТУ), which this tool works out with n = 1.25
  oneOff: {
    2: [270, 350, 430, 530, 620, 680, 730, 850, 970, 1100],
    4: [540, 700, 860, 1060, 1240, 1360, 1460, 1700, 1940, 2200],
    6: [810, 1050, 1290, 1590, 1860, 2040, 2190, 2550, 2910, 3300],
    8: [1080, 1400, 1720, 2120, 2480, 2720, 2920, 3400, 3880, 4400],
  },
  // lower value: local schemes (МТУ) and the schemes in the other chapters of SMGS 3
  local: {
    2: [440, 560, 680, 840, 980, 1080, 1150, 1350, 1550, 1750],
    4: [880, 1120, 1360, 1680, 1960, 2160, 2300, 2700, 3100, 3500],
    6: [1320, 1680, 2040, 2520, 2940, 3240, 3450, 4050, 4650, 5250],
    8: [1760, 2240, 2720, 3360, 3920, 4320, 4600, 5400, 6200, 7000],
  },
};

export interface WireResult {
  slideLong: number; // tf per lashing, formula 39
  slideCross: number; // formula 40
  tipLong: number; // formula 32, 0 when stable or not given
  tipCross: number; // formula 32a
  tipMissing: boolean; // the cargo can tip but the fixing point was not given, so tipping is not added
  force: number; // tf, the larger of (39 + 32) and (40 + 32a)
  strands: 2 | 4 | 6 | 8 | null; // null: more than 8 strands of this wire would be needed
  allowed: number | null; // kgf, table 32 for that number of strands
}

export type Stability = 'stable' | 'secure-together' | 'secure-separately' | 'special-device';

export interface SmgsResult {
  aLong: number; // tf/t
  aCross: number; // kgf/t
  aVert: number; // kgf/t
  fLong: number; // tf
  fCross: number;
  wind: number;
  frictionLong: number;
  wire?: WireResult | { error: 'wire-input' };
  frictionCross: number;
  holdLong: number; // tf the securing must hold, formula 34
  holdCross: number; // formula 35
  etaLong?: number;
  etaCross?: number;
  stability?: Stability;
}

export function smgsForces(i: SmgsInput): SmgsResult | { error: 'input' | 'too-heavy' } {
  if (!(i.cargo > 0 && i.totalCargo >= i.cargo && i.base > 0 && i.offset >= 0 && i.mu >= 0 && i.windArea >= 0)) return { error: 'input' };
  if (i.totalCargo > 72) return { error: 'too-heavy' }; // table 28 runs from a 22 t to a 94 t gross wagon
  const [a22, a94] = i.rigid ? [1.9, 1.67] : [1.2, 0.97];
  const aLong = a22 - (i.totalCargo * (a22 - a94)) / 72; // formula 5
  const aCross = 330 + (2 * (550 - 330) * i.offset) / i.base; // formula 8, table 29
  const aVert = 250 + 5 * i.offset + 2140 / Math.max(i.totalCargo, 10); // formula 10, k = 5 for one wagon
  const fLong = aLong * i.cargo;
  const fCross = (aCross * i.cargo) / 1000;
  const wind = (50 * i.windArea) / 1000; // formula 11
  const frictionLong = i.cargo * i.mu; // formula 12
  const frictionCross = (i.cargo * i.mu * (1000 - aVert)) / 1000; // formula 13
  const n = i.oneOff ? 1.25 : 1.0;
  const r: SmgsResult = {
    aLong, aCross, aVert, fLong, fCross, wind, frictionLong, frictionCross,
    holdLong: Math.max(0, fLong - frictionLong), // formula 34
    holdCross: Math.max(0, n * (fCross + wind) - frictionCross), // formula 35
  };
  const t = i.tipping;
  if (t) {
    const armLong = t.cg - t.stopLong;
    const armCross = fCross * (t.cg - t.stopCross) + wind * (t.windCentre - t.stopCross);
    r.etaLong = armLong > 0 ? t.edgeLong / (aLong * armLong) : Infinity; // formula 30
    r.etaCross = armCross > 0 ? (i.cargo * t.edgeCross) / armCross : Infinity; // formula 31
    r.stability = stability(r.etaLong, r.etaCross);
  }
  if (i.wire) r.wire = wire(i, r);
  return r;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** 11.5.2: force in each wire lashing against sliding and tipping, then its strands from table 32. */
function wire(i: SmgsInput, r: SmgsResult): WireResult | { error: 'wire-input' } {
  const w = i.wire!;
  const col = WIRE_DIAMETERS.indexOf(w.diameter);
  if (!(Number.isInteger(w.perDir) && w.perDir >= 1 && w.alpha > 0 && w.alpha < 90 && w.betaLong >= 0 && w.betaLong <= 90 && col >= 0)) return { error: 'wire-input' };
  const a = rad(w.alpha);
  const bLong = rad(w.betaLong);
  const bCross = rad(90 - w.betaLong);
  const grip = (b: number) => w.perDir * (i.mu * Math.sin(a) + Math.cos(a) * Math.cos(b));
  const slideLong = r.holdLong > 0 ? r.holdLong / grip(bLong) : 0;
  const slideCross = r.holdCross > 0 ? r.holdCross / grip(bCross) : 0;

  let tipLong = 0;
  let tipCross = 0;
  let tipMissing = false;
  const t = i.tipping;
  if (t) {
    const momentLong = 1.25 * r.fLong * (t.cg - t.stopLong) - i.cargo * t.edgeLong; // numerator of 32
    const momentCross = 1.25 * (r.fCross * (t.cg - t.stopCross) + r.wind * (t.windCentre - t.stopCross)) - i.cargo * t.edgeCross; // 32a
    const h = w.attachHeight;
    if (momentLong > 0 || momentCross > 0) {
      if (h === undefined || w.attachLong === undefined || w.attachCross === undefined) tipMissing = true;
      else {
        if (momentLong > 0) tipLong = momentLong / (w.perDir * (h * Math.cos(a) * Math.cos(bLong) + w.attachLong * Math.sin(a)));
        if (momentCross > 0) tipCross = momentCross / (w.perDir * (h * Math.cos(a) * Math.cos(bCross) + w.attachCross * Math.sin(a)));
      }
    }
  }
  const force = Math.max(slideLong + tipLong, slideCross + tipCross);
  const table = TABLE_32[i.oneOff ? 'oneOff' : 'local'];
  const strands = ([2, 4, 6, 8] as const).find((k) => table[k][col] >= force * 1000 - 1e-6) ?? null;
  return { slideLong, slideCross, tipLong, tipCross, tipMissing, force, strands, allowed: strands === null ? null : table[strands][col] };
}

/** 11.4.3: what the two safety factors against tipping mean. */
export function stability(etaLong: number, etaCross: number): Stability {
  const low = Math.min(etaLong, etaCross);
  if (low >= 1.25) return 'stable';
  if (low < 0.8 || (etaLong < 1 && etaCross < 1)) return 'special-device';
  if (low <= 1.0) return 'secure-separately';
  return 'secure-together';
}
