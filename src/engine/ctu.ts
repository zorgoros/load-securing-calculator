// CTU Code (MSC.1/Circ.1497) and IM5 (MSC.1/Circ.1498) reference values.
// Values copied from the circulars on 1 Dec 2026; see docs/research.md.

export type Leg = 'road' | 'rail' | 'seaA' | 'seaB' | 'seaC';
export type Dir = 'S' | 'F' | 'B';

/** Code chapter 5, 5.3: horizontal c and the vertical cz used with it, in g. Rail without the † short-shock values. */
export const ACCEL: Record<Leg, Record<Dir, { c: number; cz: number }>> = {
  road: { S: { c: 0.5, cz: 1.0 }, F: { c: 0.8, cz: 1.0 }, B: { c: 0.5, cz: 1.0 } },
  rail: { S: { c: 0.5, cz: 1.0 }, F: { c: 0.5, cz: 1.0 }, B: { c: 0.5, cz: 1.0 } },
  seaA: { S: { c: 0.5, cz: 1.0 }, F: { c: 0.3, cz: 0.5 }, B: { c: 0.3, cz: 0.5 } },
  seaB: { S: { c: 0.7, cz: 1.0 }, F: { c: 0.3, cz: 0.3 }, B: { c: 0.3, cz: 0.3 } },
  seaC: { S: { c: 0.8, cz: 1.0 }, F: { c: 0.4, cz: 0.2 }, B: { c: 0.4, cz: 0.2 } },
};

/** IM5 3.1 friction table (dry and wet are equal except where wet is not given). */
export const FRICTION: { id: string; mu: number }[] = [
  { id: 'timber-plywood', mu: 0.45 },
  { id: 'timber-aluminium', mu: 0.4 },
  { id: 'timber-steel', mu: 0.3 },
  { id: 'timber-shrinkfilm', mu: 0.3 },
  { id: 'planed-plywood', mu: 0.3 },
  { id: 'planed-aluminium', mu: 0.25 },
  { id: 'planed-steel', mu: 0.2 },
  { id: 'plastic-plywood', mu: 0.2 },
  { id: 'plastic-aluminium', mu: 0.15 },
  { id: 'plastic-steel', mu: 0.15 },
  { id: 'cardboard-cardboard', mu: 0.5 },
  { id: 'cardboard-pallet', mu: 0.5 },
  { id: 'bigbag-pallet', mu: 0.4 },
  { id: 'metal-rough-unpainted', mu: 0.4 },
  { id: 'metal-rough-painted', mu: 0.3 },
  { id: 'metal-smooth-unpainted', mu: 0.2 },
  { id: 'metal-smooth-painted', mu: 0.2 },
  { id: 'crate-plywood', mu: 0.45 },
  { id: 'crate-aluminium', mu: 0.3 },
  { id: 'crate-steel', mu: 0.2 },
  { id: 'concrete-rough-timber', mu: 0.7 },
  { id: 'concrete-smooth-timber', mu: 0.55 },
  { id: 'rubber', mu: 0.6 },
];

export type Surface = 'clean' | 'unswept' | 'icy' | 'oily';

/** IM5 3.2: caps on the friction factor by surface condition. A pair not in the table is passed as 0.3. */
export function frictionFor(mu: number, surface: Surface): number {
  const cap = { clean: Infinity, unswept: 0.3, icy: 0.2, oily: 0.1 }[surface];
  return Math.min(mu, cap);
}

const G = 9.81;

/** Code annex 7, 4.2.7: force a block must hold in one direction, kN (m in tonnes); 0 when friction alone holds. */
export function blockingForce(massT: number, mu: number, legs: Leg[], dir: Dir): number {
  return Math.max(0, ...legs.map((l) => massT * G * (ACCEL[l][dir].c - mu * ACCEL[l][dir].cz)));
}

/** Code annex 7, 4.3.1: tips when c·d > cz·b (d: height of the centre of gravity, b: its distance to the tipping edge). */
export function tips(legs: Leg[], dir: Dir, d: number, b: number): boolean {
  return legs.some((l) => ACCEL[l][dir].c * d > ACCEL[l][dir].cz * b);
}

/** IM5 5.2.2 to 5.2.4: MSL and pre-tension when the label lacks them. */
export const MSL_SHARE = { webReusable: 0.5, webSingle: 0.75, chain: 0.5, wireNew: 0.8, wireUsed: 0.3, strapping: 0.7 } as const;
export const defaultPretension = (breakingStrengthDaN: number) => Math.min(0.1 * breakingStrengthDaN, 1000);
