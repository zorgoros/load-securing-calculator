import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockingForce, frictionFor, tips } from './ctu.ts';
import { type LashingInput, guideFor, lashings } from './im5.ts';
import tables from './im5-tables.json' with { type: 'json' };
import { smgsForces, stability } from './smgs.ts';
import { uicChecks, uicForces } from './uic.ts';

const T = tables as any;
const near = (a: number | null | undefined, b: number, eps = 1e-9) => assert.ok(a != null && Math.abs(a - b) < eps, `${a} ≠ ${b}`);

// Printed values read by hand from MSC.1/Circ.1498 on 1 Dec 2026 (guide, material, method).
test('parsed tables match printed values', () => {
  const A = T.A.webbing.topOver;
  assert.deepEqual([A.slide.S[6], A.slide.F[6], A.slide.B[6], A.slide.S[10]], [1.1, 0.43, 1.1, null]); // µ 0.30, µ 0.50
  assert.deepEqual(A.tip.S[0], [null, null, null, 6.3, 2.9]); // H/B 0.6
  assert.deepEqual([A.tip.F[4], A.tip.B[6]], [5.9, 18]); // H/L 1.4 and 1.8
  assert.equal(T.A.webbing.spring.tip.B[6], 259);
  const Bc = T.B.chain.topOver;
  assert.deepEqual([Bc.slide.S[6], Bc.slide.F[6], Bc.slide.B[6], Bc.slide.S[14]], [1.3, 1.1, 2.5, null]);
  assert.deepEqual(Bc.tip.S[5], [15, 1.8, 1.1, 0.9, 0.78]); // H/B 1.6
  assert.deepEqual([T.C.wire.spring.slide.F[6], T.C.wire.spring.slide.B[10], T.C.wire.spring.tip.F[7]], [28, 56, 87]);
  assert.deepEqual([T.C.strapping.straight.slide.S[4], T.C.strapping.straight.slide.B[9], T.C.strapping.straight.tip.S[9]], [1.0, 2.8, 1.6]);
  const Cw = T.C.webbing.topOver;
  assert.deepEqual([Cw.slide.S[6], Cw.slide.B[6], Cw.tip.S[2], Cw.tip.F[2]], [0.43, 0.63, [null, 1.5, 0.77, 0.57, 0.48], 3.5]);
});

const base: LashingInput = {
  legs: ['road', 'rail'], material: 'webbing', method: 'topOver', msl: 2000, pretension: 400,
  mass: 1, mu: 0.3, height: 1, width: 2, length: 2, rows: 1, blocked: [],
};

test('IM5 6.2: sea area C, half-loop web pair, MSL 4,000 daN, µ 0.3 holds 8.6 t sideways', () => {
  const r = lashings({ ...base, legs: ['road', 'seaC'], method: 'halfLoop', msl: 4000, mass: 8.6 });
  assert.ok(r.ok);
  assert.equal(r.guide, 'C');
  near(r.byDir.S!.slide, 8.6);
  assert.equal(r.byDir.S!.needed, 1);
  assert.deepEqual(r.uncovered, ['F', 'B']); // half-loops hold sideways only
  const r2 = lashings({ ...base, legs: ['seaC'], method: 'halfLoop', msl: 4000, mass: 8.7 });
  assert.ok(r2.ok && r2.byDir.S!.needed === 2);
});

test('guide A top-over webbing: 1.1 t sideways and 0.43 t forward per lashing at µ 0.30', () => {
  const r = lashings({ ...base, mass: 2.2 });
  assert.ok(r.ok);
  assert.deepEqual([r.byDir.S!.slide, r.byDir.F!.slide], [1.1, 0.43]);
  assert.deepEqual([r.byDir.S!.needed, r.byDir.F!.needed, r.topOverTotal], [2, 6, 6]);
});

test('friction rounds down, height ratio rounds up; too tall is refused', () => {
  const r = lashings({ ...base, mu: 0.34, blocked: ['F', 'B'] });
  assert.ok(r.ok && r.byDir.S!.slide === 1.1); // 0.34 → 0.30 row
  const tall = lashings({ ...base, height: 2.1, width: 1, rows: 5, mass: 1, mu: 0.7, blocked: ['F', 'B'] });
  assert.ok(tall.ok && tall.byDir.S!.tip === 0.32); // H/B 2.1 → 2.2 row, 5 rows
  assert.deepEqual(lashings({ ...base, height: 3.1, width: 1 }), { ok: false, error: 'too-tall' });
});

test('cross-check: guide A top-over value equals the Code balance with 1.8 × pre-tension', () => {
  const m = (0.3 * 1.8 * 4) / (9.81 * (0.5 - 0.3)); // kN of vertical force, accel sideways 0.5, cz 1.0
  assert.equal(Math.round(m * 100) / 100, 1.1);
});

test('IM5 7.3: a 4 t package that neither slides nor tips still gets one top-over lashing', () => {
  const r = lashings({ ...base, mass: 4, mu: 0.5, blocked: ['F', 'B'] });
  assert.ok(r.ok);
  assert.equal(r.byDir.S!.needed, 0);
  assert.equal(r.topOverTotal, 1);
  const r5 = lashings({ ...base, mass: 4.1, mu: 0.5, blocked: ['F', 'B'] });
  assert.ok(r5.ok && r5.topOverTotal === 2);
});

test('guide A has webbing only: chain on road or rail uses guide B', () => {
  assert.deepEqual(guideFor(['road', 'rail'], 'chain'), { guide: 'B', substituted: true });
  assert.deepEqual(guideFor(['road', 'seaB'], 'webbing'), { guide: 'B', substituted: false });
  const r = lashings({ ...base, material: 'chain', pretension: 2000, mass: 2.6, blocked: ['F', 'B'] });
  assert.ok(r.ok && r.substituted && r.byDir.S!.slide === 2.6 && r.byDir.S!.needed === 1); // 1.3 × 2000/1000
});

test('CTU Code helpers: blocking force, tipping test, friction caps', () => {
  near(blockingForce(10, 0.3, ['road', 'rail'], 'F'), 10 * 9.81 * 0.5); // road forward 0.8 is the worst
  assert.equal(blockingForce(10, 0.6, ['rail'], 'S'), 0);
  assert.equal(tips(['road'], 'S', 1.0, 0.5), false); // 0.5 × 1.0 = 1.0 × 0.5: not more, so no tipping
  assert.equal(tips(['seaC'], 'S', 1.0, 0.5), true);
  assert.deepEqual([frictionFor(0.45, 'clean'), frictionFor(0.45, 'unswept'), frictionFor(0.45, 'icy'), frictionFor(0.45, 'oily')], [0.45, 0.3, 0.2, 0.1]);
});

test('SMGS 3 worked example: 50 t steel on timber, elastic securing, centred', () => {
  const r = smgsForces({ cargo: 50, totalCargo: 50, rigid: false, offset: 0, base: 8.65, mu: 0.4, windArea: 0, oneOff: true });
  assert.ok(!('error' in r));
  near(r.aLong, 1.2 - (50 * 0.23) / 72, 1e-12);
  near(r.fLong, 52.01, 0.01);
  near(r.holdLong, 32.01, 0.01);
  near(r.aVert, 292.8, 1e-9);
  near(r.frictionCross, 14.14, 0.01);
  near(r.holdCross, 1.25 * 16.5 - 14.14, 0.01);
  const one = smgsForces({ cargo: 50, totalCargo: 50, rigid: false, offset: 0, base: 8.65, mu: 0.4, windArea: 0, oneOff: false });
  assert.ok(!('error' in one));
  near(one.holdCross, 2.36, 0.01);
});

test('SMGS 3: crosswise force grows to 550 kgf/t over the bogie; rigid securing; limits', () => {
  const r = smgsForces({ cargo: 20, totalCargo: 20, rigid: true, offset: 4.325, base: 8.65, mu: 0.4, windArea: 0, oneOff: true });
  assert.ok(!('error' in r));
  near(r.aCross, 550);
  near(r.aLong, 1.9 - (20 * 0.23) / 72);
  assert.deepEqual(smgsForces({ cargo: 73, totalCargo: 73, rigid: false, offset: 0, base: 8.65, mu: 0.4, windArea: 0, oneOff: true }), { error: 'too-heavy' });
});

test('SMGS 3 tipping: safety factor and its four bands', () => {
  const r = smgsForces({
    cargo: 10, totalCargo: 10, rigid: false, offset: 0, base: 8.65, mu: 0.4, windArea: 0, oneOff: true,
    tipping: { cg: 1000, stopLong: 0, stopCross: 0, edgeLong: 1300, edgeCross: 500, windCentre: 0 },
  });
  assert.ok(!('error' in r));
  near(r.etaLong!, 1300 / ((1.2 - (10 * 0.23) / 72) * 1000));
  near(r.etaCross!, (10 * 500) / (3.3 * 1000)); // 330 kgf/t × 10 t = 3.3 tf
  assert.equal(r.stability, 'secure-together');
  assert.deepEqual([stability(1.3, 2), stability(1.1, 2), stability(0.9, 2), stability(0.7, 2), stability(0.95, 0.95)],
    ['stable', 'secure-together', 'secure-separately', 'special-device', 'special-device']);
});

const find = (c: ReturnType<typeof uicChecks>, id: string) => c.find((x) => x.id === id);

test("UIC: the author's big bags (top 10 cm above the side, tarpaulin) — walls hold, tarpaulin does not count", () => {
  const c = uicChecks({ goods: 'bigBags', train: 'single', mass: 48, tarpaulin: true, sideGap: 5, cgHeight: 150, wallHeight: 200 });
  assert.equal(find(c, 'tarpaulin-not-securing')!.status, 'info');
  assert.equal(find(c, 'side-gap')!.status, 'ok');
  assert.equal(find(c, 'walls-to-cg')!.status, 'ok');
  assert.equal(find(c, 'bags-cross-stacked')!.status, 'check');
});

test('UIC: billets need 50 cm end clearance on single wagons, none in block trains', () => {
  const single = uicChecks({ goods: 'billets', train: 'single', mass: 60, endClearance: 30, overhang: 60, topAboveWall: -5 });
  assert.deepEqual([find(single, 'end-clearance')!.status, find(single, 'overhang-timbers')!.status, find(single, 'tiers-below-top')!.status], ['fail', 'ok', 'ok']);
  const block = uicChecks({ goods: 'billets', train: 'block', mass: 60, endClearance: 0 });
  assert.equal(find(block, 'end-clearance')!.status, 'ok');
  assert.equal(find(block, 'overhang-timbers')!.status, 'check'); // not measured
});

test('UIC: coils over 7 t fail, nails counted by mass, container in an open wagon is not covered', () => {
  const c = uicChecks({ goods: 'coils', train: 'single', mass: 8, coilWidth: 120, coilDiameter: 200 });
  assert.equal(find(c, 'coil-group-mass')!.status, 'fail');
  assert.equal(find(c, 'coil-stands-alone')!.status, 'ok');
  assert.equal(find(c, 'scotch-nails-lengthways')!.value, 16);
  assert.equal(find(c, 'scotch-nails-crosswise')!.value, 6);
  assert.deepEqual(uicChecks({ goods: 'container', train: 'single', mass: 30 }).map((x) => x.status), ['not-covered']);
});

test('UIC 1 5.7 tipping ratios and 1.3 forces', () => {
  const c = uicChecks({ goods: 'boards', train: 'block', mass: 5, freeStanding: { base: 1.3, width: 1.0, height: 2.0 } });
  assert.deepEqual([find(c, 'tip-lengthways')!.status, find(c, 'tip-crosswise')!.status], ['ok', 'ok']); // 0.65 ≥ 0.6, 0.5 ≥ 0.5
  const s = uicChecks({ goods: 'boards', train: 'single', mass: 5, freeStanding: { base: 1.3, width: 1.0, height: 2.0 } });
  assert.equal(find(s, 'tip-lengthways')!.status, 'fail'); // 0.65 < 0.7
  // a light unit on a flat wagon needs 0.7 crosswise: 1.2 t over a 1.3 × 2.0 m side is under 1 t/m²
  const light = uicChecks({ goods: 'boards', train: 'block', mass: 20, freeStanding: { base: 1.3, width: 1.2, height: 2.0, mass: 1.2, flatWagon: true } });
  assert.deepEqual([find(light, 'tip-crosswise')!.status, find(light, 'tip-crosswise')!.limit], ['fail', 0.7]); // 0.6 < 0.7
  const f = uicForces(10, 0.4, 'single', false);
  near(f.long, 10 * 9.81 * (4 - 0.28));
  near(f.cross, 10 * 9.81 * (0.5 - 0.28));
  assert.equal(uicForces(10, 0.8, 'block', true).cross, 0);
});

test('fitted lashings: one top-over takes its share, spring lashings cover the rest (IM5 7.1)', () => {
  const base: LashingInput = { legs: ['road', 'rail'], material: 'webbing', method: 'spring', msl: 2000, pretension: 400, mass: 2.4, mu: 0.45, height: 1.6, width: 1.0, length: 1.2, rows: 1, blocked: [] };
  const alone = lashings(base);
  assert.ok(alone.ok && alone.uncovered.includes('S')); // spring lashings do not hold sideways
  const r = lashings({ ...base, fitted: { method: 'topOver', count: 1 } });
  assert.ok(r.ok);
  assert.deepEqual(r.uncovered, []);
  // sideways: the top-over lashing holds 6.4 t at µ 0.45 and H/B 1.6 is "no tip" on guide A
  assert.equal(r.byDir.S!.needed, 0);
  near(r.byDir.S!.held!.slide, 6.4);
  assert.equal(r.byDir.S!.held!.tip, Infinity);
  // forward: 2.4 − 0.91 = 1.49 t left to slide, one spring lashing holds 8.3 t; H/L 1.33 → 1.4 row, top-over holds 5.9 t from tipping
  near(r.byDir.F!.held!.slide, 0.91);
  assert.equal(r.byDir.F!.needed, 1);
  assert.equal(r.minTopOver, 0); // the fitted top-over lashing meets IM5 7.3 for 2.4 t
  // a fitted count must be whole, and the same method as the one chosen is ignored
  assert.deepEqual(lashings({ ...base, fitted: { method: 'topOver', count: 1.5 } }), { ok: false, error: 'input' });
  assert.deepEqual(lashings({ ...base, fitted: { method: 'spring', count: 3 } }), alone);
});

test('SMGS 3 wire lashings (11.5.2, table 32): 10 t steel on timber, two lashings per direction at 45° and 30°', () => {
  const input = { cargo: 10, totalCargo: 10, rigid: false, offset: 0, base: 8.65, mu: 0.4, windArea: 0, oneOff: true };
  const wire = { perDir: 2, alpha: 45, betaLong: 30, diameter: 8 };
  const r = smgsForces({ ...input, wire }) as any;
  // ΔF lengthways = 10 × (1.2 − 10 × 0.23 / 72) − 4 = 7.6806 tf; grip 2 × (0.4 sin 45° + cos 45° cos 30°) = 1.79043
  near(r.wire.slideLong, 7.680556 / 1.790430, 1e-5);
  // ΔF crosswise = 1.25 × 3.3 − 10 × 0.4 × (1000 − 464) / 1000 = 1.981 tf; grip 2 × (0.4 sin 45° + cos 45° cos 60°) = 1.27279
  near(r.wire.slideCross, 1.981 / 1.272792, 1e-5);
  near(r.wire.force, 4.28977, 1e-4);
  assert.deepEqual([r.wire.strands, r.wire.allowed], [8, 4400]); // 4,290 kgf: eight strands of 8 mm (one-off scheme)
  assert.equal((smgsForces({ ...input, wire: { ...wire, diameter: 6 } }) as any).wire.strands, null); // 6 mm tops out at 2,480
  assert.equal((smgsForces({ ...input, oneOff: false, wire: { ...wire, diameter: 6 } }) as any).wire.strands, null);
  assert.deepEqual((smgsForces({ ...input, wire: { ...wire, diameter: 9 } }) as any).wire, { error: 'wire-input' });

  // tipping adds formula 32: η lengthways = 1000 / (1.168 × 1500) = 0.57, so the lashings must also hold it
  const tipping = { cg: 1500, stopLong: 0, stopCross: 0, edgeLong: 1000, edgeCross: 500, windCentre: 1500 };
  const missing = smgsForces({ ...input, tipping, wire }) as any;
  assert.ok(missing.wire.tipMissing);
  const t = (smgsForces({ ...input, tipping, wire: { ...wire, attachHeight: 1500, attachLong: 300, attachCross: 300 } }) as any).wire;
  near(t.tipLong, (1.25 * 11.680556 * 1500 - 10000) / (2 * (1500 * Math.SQRT1_2 * Math.cos(Math.PI / 6) + 300 * Math.SQRT1_2)), 1e-4);
  near(t.tipCross, (1.25 * 3.3 * 1500 - 5000) / (2 * (1500 * Math.SQRT1_2 * 0.5 + 300 * Math.SQRT1_2)), 1e-4);
  near(t.force, t.slideLong + t.tipLong);
  assert.equal(t.strands, null);
});
