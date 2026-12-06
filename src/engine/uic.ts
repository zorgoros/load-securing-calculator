// Goods loaded straight into a standard-gauge wagon: UIC Loading Guidelines Volume 1 (principles) and
// Volume 2 (sheets by type of goods), 1 April 2026. The engine returns rule ids, references and numbers;
// the page writes the words. UIC text is "all rights reserved": the page cites, it does not reprint.

export type Goods = 'bulk' | 'bigBags' | 'billets' | 'rebar' | 'bars' | 'coils' | 'boards' | 'container';
export type Train = 'single' | 'block'; // block also covers combined transport and long-stroke shock absorbers

export interface UicInput {
  goods: Goods;
  train: Train;
  mass: number; // t, the unit or group checked
  tarpaulin?: boolean;
  topAboveWall?: number; // cm, load top minus wall top (negative when below)
  sideGap?: number; // cm, largest gap to the walls, sides or stanchions
  endClearance?: number; // cm, smallest free space at an end of the wagon
  overhang?: number; // cm, how far the goods reach past the timbers or bearers
  cgHeight?: number; // cm, centre of gravity above the floor
  wallHeight?: number; // cm, height of the walls, sides or stanchions holding the load
  tiers?: number;
  loadShare?: number; // % of the wagon's load limit (rebar on a bogie wagon)
  coilWidth?: number; // cm
  coilDiameter?: number; // cm
  stackHeight?: number; // m (boards, smooth-coated)
  freeStanding?: { base: number; width: number; height: number; mass?: number; flatWagon?: boolean }; // m (mass in t, the unit's own; defaults to mass), for UIC 1 5.7
}

export type Status = 'ok' | 'fail' | 'check' | 'info' | 'not-covered';
export interface Check { id: string; ref: string; status: Status; value?: number; limit?: number }

/** A rule with a limit: 'check' when the measurement was not given. */
const rule = (id: string, ref: string, value: number | undefined, limit: number, kind: 'max' | 'min'): Check =>
  value === undefined
    ? { id, ref, status: 'check', limit }
    : { id, ref, status: (kind === 'max' ? value <= limit : value >= limit) ? 'ok' : 'fail', value, limit };

const nails = (massT: number, perNailT: number) => Math.ceil(massT / perNailT - 1e-9);

export function uicChecks(i: UicInput): Check[] {
  if (i.goods === 'container') return [{ id: 'container-in-open-wagon', ref: 'UIC 1 1.4; UIC 2 9.2', status: 'not-covered' }];
  const out: Check[] = [];
  const end = i.train === 'single' ? 50 : 0;
  const heldByWalls = ['bigBags', 'billets', 'rebar', 'bars'].includes(i.goods);

  if (i.tarpaulin) out.push({ id: 'tarpaulin-not-securing', ref: 'UIC 1 2.4; UIC 2 0.3', status: 'info' });
  out.push({ id: 'not-on-walls', ref: 'UIC 1 2.3', status: 'check' });
  if (heldByWalls) {
    out.push(rule('side-gap', 'UIC 1 5.4.1', i.sideGap, 10, 'max'));
    if (i.cgHeight !== undefined && i.wallHeight !== undefined) out.push(rule('walls-to-cg', 'UIC 1 5.4.1', i.cgHeight, i.wallHeight, 'max'));
    else out.push({ id: 'walls-to-cg', ref: 'UIC 1 5.4.1', status: 'check' });
  }

  switch (i.goods) {
    case 'bulk':
      out.push(rule('bulk-below-top', 'UIC 2 0.4', i.topAboveWall, -10, 'max'));
      break;
    case 'bigBags':
      out.push({ id: 'bags-cross-stacked', ref: 'UIC 2 9.0.1', status: 'check' });
      break;
    case 'billets':
      out.push(rule('tiers-below-top', 'UIC 2 1.6.4', i.topAboveWall, 0, 'max'));
      out.push(rule('overhang-timbers', 'UIC 2 1.6.4', i.overhang, 50, 'min'));
      out.push(rule('end-clearance', 'UIC 2 1.6.4', i.endClearance, end, 'min'));
      break;
    case 'rebar':
      out.push(rule('tiers', 'UIC 2 1.6.5', i.tiers, 4, 'max'));
      out.push(rule('overhang-timbers', 'UIC 2 1.6.5', i.overhang, 100, 'min'));
      out.push(rule('end-clearance', 'UIC 2 1.6.5', i.endClearance, 50, 'min'));
      out.push(rule('load-share', 'UIC 2 1.6.5', i.loadShare, 85, 'max'));
      break;
    case 'bars':
      out.push(rule('overhang-timbers', 'UIC 2 1.6.3', i.overhang, 50, 'min'));
      out.push(rule('end-clearance', 'UIC 2 1.6.3', i.endClearance, end, 'min'));
      break;
    case 'coils': {
      out.push(rule('coil-group-mass', 'UIC 2 1.3.1', i.mass, 7, 'max'));
      const ratio = i.coilWidth !== undefined && i.coilDiameter ? i.coilWidth / i.coilDiameter : undefined;
      out.push(rule('coil-stands-alone', 'UIC 2 1.3.1', ratio, 0.5, 'min'));
      out.push(rule('end-clearance', 'UIC 2 1.3.1', i.endClearance, 50, 'min'));
      out.push({ id: 'scotch-nails-lengthways', ref: 'UIC 2 1.3.1', status: 'info', value: nails(i.mass, i.train === 'single' ? 0.5 : 2) });
      out.push({ id: 'scotch-nails-crosswise', ref: 'UIC 2 1.3.1', status: 'info', value: nails(i.mass, 1.5) });
      break;
    }
    case 'boards':
      out.push(rule('stack-height', 'UIC 2 2.9', i.stackHeight, 1.8, 'max'));
      out.push({ id: 'board-nails-crosswise', ref: 'UIC 2 2.9', status: 'info', value: nails(i.mass, 1.5) });
      break;
  }

  if (i.freeStanding) {
    const f = i.freeStanding;
    const light = f.flatWagon && (f.mass ?? i.mass) / (f.base * f.height) < 1; // 5.7: under 1 t per m² of side area
    out.push(rule('tip-lengthways', 'UIC 1 5.7', f.base / f.height, i.train === 'single' ? 0.7 : 0.6, 'min'));
    out.push(rule('tip-crosswise', 'UIC 1 5.7', f.width / f.height, light ? 0.7 : 0.5, 'min'));
  }
  return out;
}

/**
 * UIC 1 1.3 accelerations (lengthways 4 g rigidly secured, 1 g when the goods may slide or in block trains;
 * crosswise 0.5 g; vertical 0.3 g against friction), combined as the CTU Code combines them (annex 7, 4.2.7).
 * Force in kN the securing must hold, 0 when friction alone holds.
 */
export function uicForces(massT: number, mu: number, train: Train, maySlide: boolean): { long: number; cross: number } {
  const g = 9.81;
  const long = train === 'block' || maySlide ? 1 : 4;
  const hold = (c: number) => Math.max(0, massT * g * (c - mu * (1 - 0.3)));
  return { long: hold(long), cross: hold(0.5) };
}
