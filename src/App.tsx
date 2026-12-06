import React, { useEffect, useMemo, useRef, useState } from 'react';
import { blockingForce, type Dir, FRICTION, frictionFor, type Leg, type Surface } from './engine/ctu.ts';
import { lashings, type Material, type Method, REFERENCE } from './engine/im5.ts';
import { SMGS_FRICTION, smgsForces, WIRE_DIAMETERS } from './engine/smgs.ts';
import { type Check, type Goods, type Train, uicChecks } from './engine/uic.ts';
import { fill, type Language, type Mode, strings, type Strings } from './i18n.ts';
import { mountWorld } from './world.ts';

const pageLang = (): Language => {
  const l = document.documentElement.lang.slice(0, 2);
  return l === 'fa' || l === 'ru' ? l : 'en';
};

/** A typed number: Persian and Arabic digits and either decimal mark are accepted; empty or bad is undefined. */
export const num = (s: string): number | undefined => {
  const t = s.trim().replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[٫,]/g, '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
};

type Sea = 'none' | 'seaA' | 'seaB' | 'seaC';
interface LForm { sea: Sea; mass: string; height: string; width: string; length: string; rows: string; pair: string; surface: Surface; material: Material; method: Method; msl: string; pretension: string; blocked: Dir[]; fitMethod: Method | ''; fitCount: string }
interface WForm {
  network: 'uic' | 'smgs'; goods: Goods; train: Train; mass: string; tarpaulin: boolean;
  topAboveWall: string; sideGap: string; endClearance: string; overhang: string; cgHeight: string; wallHeight: string; tiers: string; loadShare: string; coilWidth: string; coilDiameter: string; stackHeight: string;
  fsBase: string; fsWidth: string; fsHeight: string; fsMass: string; fsFlat: boolean;
  sCargo: string; sTotal: string; rigid: boolean; sPair: string; offset: string; base: string; windArea: string; tipCg: string; tipEdgeLong: string; tipEdgeCross: string; tipStop: string;
  wireOn: boolean; wirePerDir: string; wireAlpha: string; wireBeta: string; wireDiameter: string; wireAttachHeight: string; wireAttachLong: string; wireAttachCross: string;
}

const blankL = (): LForm => ({ sea: 'none', mass: '', height: '', width: '', length: '', rows: '1', pair: '', surface: 'clean', material: 'webbing', method: 'topOver', msl: '2000', pretension: '400', blocked: [], fitMethod: '', fitCount: '' });
const blankW = (): WForm => ({
  network: 'uic', goods: 'bigBags', train: 'single', mass: '', tarpaulin: false,
  topAboveWall: '', sideGap: '', endClearance: '', overhang: '', cgHeight: '', wallHeight: '', tiers: '', loadShare: '', coilWidth: '', coilDiameter: '', stackHeight: '',
  fsBase: '', fsWidth: '', fsHeight: '', fsMass: '', fsFlat: false,
  sCargo: '', sTotal: '', rigid: false, sPair: 'steel-wood', offset: '0', base: '8.65', windArea: '0', tipCg: '', tipEdgeLong: '', tipEdgeCross: '', tipStop: '0',
  wireOn: false, wirePerDir: '2', wireAlpha: '45', wireBeta: '30', wireDiameter: '6', wireAttachHeight: '', wireAttachLong: '', wireAttachCross: '',
});
const EXAMPLE_L: Record<Exclude<Mode, 'wagon'>, Partial<LForm>> = {
  container: { sea: 'seaA', mass: '2.4', height: '1.6', width: '1.0', length: '1.2', pair: 'timber-plywood', blocked: ['F'] },
  truck: { mass: '8', height: '1.4', width: '2.2', length: '3', pair: 'timber-aluminium' },
  railContainer: { mass: '10', height: '1.1', width: '1.1', length: '1.1', rows: '2', pair: 'bigbag-pallet', blocked: ['F', 'B'] },
};
// A common case: 48 one-tonne big bags in two layers, the top about 10 cm above the sides, a tarpaulin over all.
const EXAMPLE_W: Partial<WForm> = { mass: '48', tarpaulin: true, topAboveWall: '10', sideGap: '5', cgHeight: '105', wallHeight: '206', sCargo: '50' };

// The fields each kind of goods is checked on (src/engine/uic.ts).
const WALLS = ['sideGap', 'cgHeight', 'wallHeight'] as const;
const FIELDS: Record<Goods, (keyof WForm)[]> = {
  bulk: ['topAboveWall'],
  bigBags: [...WALLS],
  billets: [...WALLS, 'topAboveWall', 'overhang', 'endClearance'],
  rebar: [...WALLS, 'tiers', 'overhang', 'endClearance', 'loadShare'],
  bars: [...WALLS, 'overhang', 'endClearance'],
  coils: ['coilWidth', 'coilDiameter', 'endClearance'],
  boards: ['stackHeight'],
  container: [],
};
const DIRS: Dir[] = ['S', 'F', 'B'];

// Outside the app, so typing never remounts the input.
const Field = ({ id, label, hint, children }: { id: string; label: string; hint?: string; children: React.ReactNode }) => (
  <div>
    <label className="field" htmlFor={id}>{label}{hint && <small>{hint}</small>}</label>
    {children}
  </div>
);
const TF_KN = 9.81;

export const App: React.FC = () => {
  const lang = pageLang();
  const t = strings[lang];
  const nf = useMemo(() => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }), [lang]);
  const n2 = (x: number) => nf.format(Math.round(x * 100) / 100);
  const mu2 = useMemo(() => new Intl.NumberFormat(lang, { minimumFractionDigits: 2 }), [lang]);

  const [mode, setMode] = useState<Mode>('container');
  const [l, setL] = useState<LForm>(blankL);
  const [w, setW] = useState<WForm>(blankW);
  const [copyStatus, setCopyStatus] = useState('');
  const setLf = (p: Partial<LForm>) => setL((x) => ({ ...x, ...p }));
  const setWf = (p: Partial<WForm>) => setW((x) => ({ ...x, ...p }));

  // The yard in the hero lights the chosen mode.
  const world = useRef<ReturnType<typeof mountWorld> | undefined>(undefined);
  useEffect(() => {
    if (world.current === undefined) world.current = mountWorld();
    world.current?.update(mode);
  }, [mode]);

  const example = () => {
    if (mode === 'wagon') setW({ ...blankW(), network: w.network, ...EXAMPLE_W });
    else setL({ ...blankL(), ...EXAMPLE_L[mode] });
    setCopyStatus('');
  };
  const startOver = () => {
    if (!confirm(t.askClear)) return;
    setL(blankL());
    setW(blankW());
    setCopyStatus('');
  };

  // ---- Lashings (container, truck, container on a wagon)
  const legs: Leg[] = mode === 'truck' ? ['road'] : mode === 'container' && l.sea !== 'none' ? ['road', 'rail', l.sea] : ['road', 'rail'];
  const mu = frictionFor(FRICTION.find((p) => p.id === l.pair)?.mu ?? 0.3, l.surface);
  const fitCount = num(l.fitCount);
  const lIn = { mass: num(l.mass), height: num(l.height), width: num(l.width), length: num(l.length), msl: num(l.msl), pretension: num(l.pretension), rows: num(l.rows) ?? 1 };
  const lStarted = lIn.mass !== undefined;
  const lr = lStarted
    ? lashings({ legs, material: l.material, method: l.method, mass: lIn.mass!, mu, height: lIn.height ?? 0, width: lIn.width ?? 0, length: lIn.length ?? 0, msl: lIn.msl ?? 0, pretension: lIn.pretension ?? 0, rows: lIn.rows, blocked: l.blocked, fitted: l.fitMethod && fitCount ? { method: l.fitMethod, count: fitCount } : undefined })
    : null;

  // ---- Goods in a wagon
  const wNum = (k: keyof WForm) => num(String(w[k]));
  const wMass = w.network === 'uic' ? wNum('mass') : wNum('sCargo');
  const fs = [wNum('fsBase'), wNum('fsWidth'), wNum('fsHeight')];
  const freeStanding = fs.every((x) => x !== undefined && x > 0) ? { base: fs[0]!, width: fs[1]!, height: fs[2]!, mass: wNum('fsMass'), flatWagon: w.fsFlat } : undefined;
  const checks: Check[] | null =
    w.network === 'uic' && wMass !== undefined && wMass > 0
      ? uicChecks({
          goods: w.goods, train: w.train, mass: wMass, tarpaulin: w.tarpaulin, freeStanding,
          ...Object.fromEntries(FIELDS[w.goods].map((k) => [k, wNum(k)])),
        })
      : null;
  const tipping = [wNum('tipCg'), wNum('tipEdgeLong'), wNum('tipEdgeCross')].every((x) => x !== undefined && x > 0);
  const sr =
    w.network === 'smgs' && wMass !== undefined
      ? smgsForces({
          cargo: wMass, totalCargo: wNum('sTotal') ?? wMass, rigid: w.rigid, offset: wNum('offset') ?? 0, base: wNum('base') ?? 8.65,
          mu: SMGS_FRICTION[w.sPair], windArea: wNum('windArea') ?? 0, oneOff: true,
          tipping: tipping ? { cg: wNum('tipCg')!, stopLong: wNum('tipStop') ?? 0, stopCross: wNum('tipStop') ?? 0, edgeLong: wNum('tipEdgeLong')!, edgeCross: wNum('tipEdgeCross')!, windCentre: wNum('tipCg')! } : undefined,
          wire: w.wireOn
            ? { perDir: wNum('wirePerDir') ?? 0, alpha: wNum('wireAlpha') ?? 0, betaLong: wNum('wireBeta') ?? -1, diameter: wNum('wireDiameter') ?? 0, attachHeight: wNum('wireAttachHeight'), attachLong: wNum('wireAttachLong'), attachCross: wNum('wireAttachCross') }
            : undefined,
        })
      : null;

  // ---- The headline, shown on the sheet and pinned on a phone
  let headline = t.summaryNone;
  if (mode !== 'wagon' && lr) {
    if (!lr.ok) headline = lr.error === 'too-tall' ? t.errTooTall : t.errInput;
    else if (l.method === 'topOver') headline = fill(t.needLashings.topOver, { n: n2(lr.topOverTotal!) });
    else {
      const parts = DIRS.filter((d) => lr.byDir[d]?.needed).map((d) => fill(l.method === 'halfLoop' ? t.pairsS : t.perDir[d], { n: n2(lr.byDir[d]!.needed) }));
      headline = parts.length ? `${t.methods[l.method].split(':')[0]}: ${parts.join(' · ')}` : t.noneNeeded;
    }
  } else if (mode === 'wagon' && checks) {
    const fails = checks.filter((c) => c.status === 'fail').length;
    const open = checks.filter((c) => c.status === 'check').length;
    headline = checks[0].status === 'not-covered' ? t.status['not-covered'] : fails ? fill(t.uicFails, { n: n2(fails) }) : open ? fill(t.uicOpen, { n: n2(open) }) : t.uicAllOk;
  } else if (mode === 'wagon' && sr) {
    headline = 'error' in sr ? (sr.error === 'too-heavy' ? t.errTooHeavy : t.errWagonInput) : `${t.forceLong} ${fill(t.tonnesForce, { x: n2(sr.holdLong) })} · ${t.forceCross} ${fill(t.tonnesForce, { x: n2(sr.holdCross) })}`;
  }

  const copy = async () => {
    const sheet = document.getElementById('sheet');
    const text = sheet && headline !== t.summaryNone ? `${sheet.innerText.trim()}\n\nmostahub.com/insights/load-securing-calculator` : '';
    if (!text) return setCopyStatus(t.nothing);
    try { await navigator.clipboard.writeText(text); return setCopyStatus(t.copied); } catch {}
    if (sheet) getSelection()?.selectAllChildren(sheet);
    setCopyStatus(t.copyFailed);
  };

  // ---- Small field helpers
  const lNum = (k: keyof LForm, label: string, hint?: string) => (
    <Field id={`l-${k}`} label={label} hint={hint}><input id={`l-${k}`} inputMode="decimal" value={String(l[k])} onChange={(e) => setLf({ [k]: e.target.value } as Partial<LForm>)} /></Field>
  );
  const wNumField = (k: keyof WForm, label: string, hint?: string) => (
    <Field key={k} id={`w-${k}`} label={label} hint={hint}><input id={`w-${k}`} inputMode="decimal" value={String(w[k])} onChange={(e) => setWf({ [k]: e.target.value } as Partial<WForm>)} /></Field>
  );

  return (
    <>
      <form className="panel" id="calc" autoComplete="off" noValidate onSubmit={(e) => e.preventDefault()}>
        <p className="live-tag"><i className="dot" aria-hidden="true" />{t.liveTag}</p>
        <div className="opts modes" role="tablist" aria-label={t.modesLabel}>
          {(Object.keys(t.modes) as Mode[]).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={m === mode} onClick={() => { setMode(m); setCopyStatus(''); }}>{t.modes[m]}</button>
          ))}
        </div>
        <p className="hint">{t.modeNote[mode]}</p>

        {mode !== 'wagon' ? (
          <>
            <fieldset>
              <legend>{t.cargo}</legend>
              {lNum('mass', t.mass)}
              <div className="three">{lNum('height', t.height)}{lNum('width', t.width)}{lNum('length', t.length)}</div>
              <Field id="l-pair" label={t.friction}>
                <select id="l-pair" value={l.pair} onChange={(e) => setLf({ pair: e.target.value })}>
                  <option value="">{t.frictionOther}</option>
                  {FRICTION.map((p) => <option key={p.id} value={p.id}>{`${t.pairs[p.id]} · ${mu2.format(p.mu)}`}</option>)}
                </select>
              </Field>
              <Field id="l-surface" label={t.surface}>
                <select id="l-surface" value={l.surface} onChange={(e) => setLf({ surface: e.target.value as Surface })}>
                  {(Object.keys(t.surfaces) as Surface[]).map((s) => <option key={s} value={s}>{t.surfaces[s]}</option>)}
                </select>
              </Field>
            </fieldset>
            {mode === 'container' && (
              <fieldset>
                <legend>{t.journey}</legend>
                <Field id="l-sea" label={t.sea} hint={t.seaHint}>
                  <select id="l-sea" value={l.sea} onChange={(e) => setLf({ sea: e.target.value as Sea })}>
                    {(Object.keys(t.seaOpts) as Sea[]).map((s) => <option key={s} value={s}>{t.seaOpts[s]}</option>)}
                  </select>
                </Field>
              </fieldset>
            )}
            <fieldset>
              <legend>{t.lashing}</legend>
              <Field id="l-material" label={t.material}>
                <select id="l-material" value={l.material} onChange={(e) => { const m = e.target.value as Material; setLf({ material: m, msl: String(REFERENCE[m].msl), pretension: String(REFERENCE[m].pretension) }); }}>
                  {(Object.keys(t.materials) as Material[]).map((m) => <option key={m} value={m}>{t.materials[m]}</option>)}
                </select>
              </Field>
              <Field id="l-method" label={t.method}>
                <select id="l-method" value={l.method} onChange={(e) => { const m = e.target.value as Method; setLf({ method: m, ...(m === l.fitMethod && { fitMethod: '' as const }) }); }}>
                  {(Object.keys(t.methods) as Method[]).map((m) => <option key={m} value={m}>{t.methods[m]}</option>)}
                </select>
              </Field>
              <div className="two">{lNum('msl', t.msl)}{lNum('pretension', t.pretension)}</div>
              <p className="hint">{t.mslHint} {t.pretensionHint}</p>
              <p className="field">{t.blocked}</p>
              <div className="checks">
                {DIRS.map((d) => (
                  <label key={d} className="check">
                    <input type="checkbox" checked={l.blocked.includes(d)} onChange={(e) => setLf({ blocked: e.target.checked ? [...l.blocked, d] : l.blocked.filter((x) => x !== d) })} />
                    <span>{t.dirs[d]}</span>
                  </label>
                ))}
              </div>
              <details className="more">
                <summary>{t.more}</summary>
                {lNum('rows', t.rows, t.rowsHint)}
                <p className="field">{t.fitted}</p>
                <div className="two">
                  <Field id="l-fitMethod" label={t.method}>
                    <select id="l-fitMethod" value={l.fitMethod} onChange={(e) => setLf({ fitMethod: e.target.value as Method | '' })}>
                      <option value="">{t.fitNone}</option>
                      {(Object.keys(t.methods) as Method[]).filter((m) => m !== l.method).map((m) => <option key={m} value={m}>{t.methods[m].split(':')[0]}</option>)}
                    </select>
                  </Field>
                  {lNum('fitCount', t.fitCount)}
                </div>
              </details>
            </fieldset>
          </>
        ) : (
          <>
            <fieldset>
              <legend>{t.network}</legend>
              <div className="choice">
                {(['uic', 'smgs'] as const).map((n) => (
                  <label key={n}><input type="radio" name="network" checked={w.network === n} onChange={() => setWf({ network: n })} /><span>{t.networks[n]}</span></label>
                ))}
              </div>
            </fieldset>
            {w.network === 'uic' ? (
              <>
                <fieldset>
                  <legend>{t.goods}</legend>
                  <Field id="w-goods" label={t.goods}>
                    <select id="w-goods" value={w.goods} onChange={(e) => setWf({ goods: e.target.value as Goods })}>
                      {(Object.keys(t.goodsOpts) as Goods[]).map((g) => <option key={g} value={g}>{t.goodsOpts[g]}</option>)}
                    </select>
                  </Field>
                  <Field id="w-train" label={t.train}>
                    <select id="w-train" value={w.train} onChange={(e) => setWf({ train: e.target.value as Train })}>
                      {(Object.keys(t.trains) as Train[]).map((x) => <option key={x} value={x}>{t.trains[x]}</option>)}
                    </select>
                  </Field>
                  {wNumField('mass', t.wMass, w.goods === 'coils' ? t.wMassHint.coils : t.wMassHint.other)}
                  <label className="check"><input type="checkbox" checked={w.tarpaulin} onChange={(e) => setWf({ tarpaulin: e.target.checked })} /><span>{t.tarpaulin}</span></label>
                </fieldset>
                {FIELDS[w.goods].length > 0 && (
                  <fieldset>
                    <legend>{t.measures}</legend>
                    <div className="two">{FIELDS[w.goods].map((k) => wNumField(k, (t as any)[k], k === 'topAboveWall' ? t.topAboveWallHint : undefined))}</div>
                  </fieldset>
                )}
                {w.goods !== 'container' && (
                  <details className="more">
                    <summary>{t.fsTitle}</summary>
                    <p className="hint">{t.fsHint}</p>
                    <div className="two">{wNumField('fsBase', t.fsBase)}{wNumField('fsWidth', t.fsWidth)}{wNumField('fsHeight', t.fsHeight)}{wNumField('fsMass', t.fsMass)}</div>
                    <label className="check"><input type="checkbox" checked={w.fsFlat} onChange={(e) => setWf({ fsFlat: e.target.checked })} /><span>{t.fsFlat}</span></label>
                  </details>
                )}
              </>
            ) : (
              <fieldset>
                <legend>{t.cargo}</legend>
                {wNumField('sCargo', t.sCargo)}
                <Field id="w-rigid" label={t.rigid}>
                  <select id="w-rigid" value={w.rigid ? 'rigid' : 'elastic'} onChange={(e) => setWf({ rigid: e.target.value === 'rigid' })}>
                    <option value="elastic">{t.rigidOpts.elastic}</option>
                    <option value="rigid">{t.rigidOpts.rigid}</option>
                  </select>
                </Field>
                <Field id="w-sPair" label={t.sFriction}>
                  <select id="w-sPair" value={w.sPair} onChange={(e) => setWf({ sPair: e.target.value })}>
                    {Object.keys(SMGS_FRICTION).map((k) => <option key={k} value={k}>{t.sPairs[k]}</option>)}
                  </select>
                </Field>
                <details className="more">
                  <summary>{t.more}</summary>
                  {wNumField('sTotal', t.sTotal, t.sTotalHint)}
                  <div className="two">{wNumField('offset', t.offset)}{wNumField('base', t.base, t.baseHint)}</div>
                  {wNumField('windArea', t.windArea)}
                  <p className="field">{t.tipTitle}</p>
                  <div className="two">{wNumField('tipCg', t.tipCg)}{wNumField('tipStop', t.tipStop)}{wNumField('tipEdgeLong', t.tipEdgeLong)}{wNumField('tipEdgeCross', t.tipEdgeCross)}</div>
                </details>
                <details className="more">
                  <summary>{t.wireTitle}</summary>
                  <label className="check"><input type="checkbox" checked={w.wireOn} onChange={(e) => setWf({ wireOn: e.target.checked })} /><span>{t.wireOn}</span></label>
                  <div className="two">
                    {wNumField('wirePerDir', t.wirePerDir)}
                    <Field id="w-wireDiameter" label={t.wireDiameter}>
                      <select id="w-wireDiameter" value={w.wireDiameter} onChange={(e) => setWf({ wireDiameter: e.target.value })}>
                        {WIRE_DIAMETERS.map((d) => <option key={d} value={String(d)}>{n2(d)}</option>)}
                      </select>
                    </Field>
                    {wNumField('wireAlpha', t.wireAlpha)}{wNumField('wireBeta', t.wireBeta)}
                  </div>
                  <p className="hint">{t.wireAttachHint}</p>
                  <div className="two">{wNumField('wireAttachHeight', t.wireAttachHeight)}{wNumField('wireAttachLong', t.wireAttachLong)}{wNumField('wireAttachCross', t.wireAttachCross)}</div>
                </details>
              </fieldset>
            )}
          </>
        )}

        <div className="actions end">
          <button type="button" onClick={example}>{t.example}</button>
          <button type="button" onClick={startOver}>{t.clear}</button>
        </div>
        <p className="live">
          <span role="status" aria-live="polite">{headline}</span>
          <a className="jump" href="#brief-col">{t.seeResult}</a>
        </p>
      </form>

      <div className="brief-col" id="brief-col">
        <div className="actions">
          <button type="button" id="copy" onClick={copy}>{t.copy}</button>
          <button type="button" onClick={() => print()}>{t.print}</button>
        </div>
        <p id="copy-status" className="note" role="status" aria-live="polite">{copyStatus}</p>
        <article className="sheet" id="sheet" tabIndex={-1}>
          <p className="sheet-kicker">{t.result} · {t.modes[mode]}</p>
          <h3>{headline}</h3>
          {mode !== 'wagon' && lr?.ok && <LashingSheet t={t} n2={n2} r={lr} method={l.method} legs={legs} mass={lIn.mass!} mu={mu} blocked={l.blocked} over={(lIn.pretension ?? 0) > (lIn.msl ?? 0) / 2} fitted={l.fitMethod && fitCount ? fill(t.fittedNote, { n: n2(fitCount), method: t.methods[l.fitMethod].split(':')[0] }) : ''} />}
          {mode === 'wagon' && checks && (
            <>
              <ul className="checklist">
                {checks.map((c) => (
                  <li key={c.id}>
                    <span className={`chip ${c.status === 'ok' ? 'ok' : c.status === 'fail' || c.status === 'not-covered' ? 'bad' : c.status === 'check' ? 'warn' : 'info'}`}>{t.status[c.status]}</span>{' '}
                    {fill(t.checks[c.id], { limit: c.limit === undefined ? '' : n2(c.limit), value: c.value === undefined ? '' : n2(c.value) })}
                    {c.value !== undefined && !c.id.includes('nails') && <small> · {fill(t.measured, { value: n2(c.value) })}</small>}
                    <small className="ref"> · {c.ref}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
          {mode === 'wagon' && sr && !('error' in sr) && (
            <>
              <h4>{t.forcesTitle}</h4>
              <p>{t.forceLong}: {sr.holdLong > 0 ? fill(t.tf, { x: n2(sr.holdLong), kn: n2(sr.holdLong * TF_KN) }) : t.frictionHolds}</p>
              <p>{t.forceCross}: {sr.holdCross > 0 ? fill(t.tf, { x: n2(sr.holdCross), kn: n2(sr.holdCross * TF_KN) }) : t.frictionHolds}</p>
              {sr.stability && (
                <p>
                  <span className={`chip ${sr.stability === 'stable' ? 'ok' : sr.stability === 'special-device' ? 'bad' : 'warn'}`}>{sr.stability === 'stable' ? t.status.ok : '!'}</span> {t.stability[sr.stability]}{' '}
                  <small>{fill(t.eta, { long: Number.isFinite(sr.etaLong!) ? n2(sr.etaLong!) : '∞', cross: Number.isFinite(sr.etaCross!) ? n2(sr.etaCross!) : '∞' })}</small>
                </p>
              )}
              {sr.wire && (
                <>
                  <h4>{t.wireTitle}</h4>
                  {'error' in sr.wire ? <p><span className="chip bad">!</span> {t.errWire}</p> : (
                    <>
                      <p>{fill(t.wireLong, { x: fill(t.tf, { x: n2(sr.wire.slideLong + sr.wire.tipLong), kn: n2((sr.wire.slideLong + sr.wire.tipLong) * TF_KN) }) })}</p>
                      <p>{fill(t.wireCross, { x: fill(t.tf, { x: n2(sr.wire.slideCross + sr.wire.tipCross), kn: n2((sr.wire.slideCross + sr.wire.tipCross) * TF_KN) }) })}</p>
                      <p>
                        {sr.wire.force === 0 ? <><span className="chip ok">{t.status.ok}</span> {t.frictionHolds}</>
                          : sr.wire.strands ? <><span className="chip ok">{t.status.ok}</span> {fill(t.wireStrands, { n: n2(sr.wire.strands), d: n2(num(w.wireDiameter)!), kgf: n2(sr.wire.allowed!) })}</>
                          : <><span className="chip bad">{t.status.fail}</span> {fill(t.wireTooMany, { d: n2(num(w.wireDiameter)!) })}</>}
                      </p>
                      <ul className="notes">
                        {sr.wire.tipMissing && <li><span className="chip warn">!</span> {t.wireTipMissing}</li>}
                        <li>{t.wireNote}</li>
                      </ul>
                    </>
                  )}
                </>
              )}
            </>
          )}
          <details className="how">
            <summary>{t.how}</summary>
            <p>{mode !== 'wagon' ? t.howLashing : w.network === 'uic' ? t.howUic : t.howSmgs}</p>
          </details>
          <p className="sheet-foot">{t.disclaimer}</p>
        </article>
      </div>
    </>
  );
};

const LashingSheet: React.FC<{
  t: Strings; n2: (x: number) => string; r: Extract<ReturnType<typeof lashings>, { ok: true }>;
  method: Method; legs: Leg[]; mass: number; mu: number; blocked: Dir[]; over: boolean; fitted: string;
}> = ({ t, n2, r, method, legs, mass, mu, blocked, over, fitted }) => {
  const held = (v: number | null, none: string) => (v === null ? none : fill(t.tonnes, { x: n2(v) }));
  const dirs = DIRS.filter((d) => r.byDir[d]);
  const anyHeld = dirs.some((d) => r.byDir[d]!.held);
  // what the fitted lashings hold against both sliding and tipping
  const fitHolds = (h: { slide: number; tip: number }) => (Math.min(h.slide, h.tip) >= mass ? t.heldAll : fill(t.tonnes, { x: n2(Math.min(h.slide, h.tip)) }));
  return (
    <>
      <p><span className="chip info">{fill(t.guideChip, { g: r.guide })}</span></p>
      {dirs.length > 0 && (
        <table className="dirs">
          <thead><tr><th scope="col">{t.colDir}</th><th scope="col">{t.colSlide}</th><th scope="col">{t.colTip}</th>{anyHeld && <th scope="col">{t.colFitted}</th>}<th scope="col">{t.colNeed}</th></tr></thead>
          <tbody>
            {dirs.map((d) => (
              <tr key={d}>
                <th scope="row">{t.dirs[d]}</th>
                {r.byDir[d]!.acts === false ? <><td>–</td><td>–</td></> : <><td>{held(r.byDir[d]!.slide, t.noSlide)}</td><td>{held(r.byDir[d]!.tip, t.noTip)}</td></>}
                {anyHeld && <td>{r.byDir[d]!.held ? fitHolds(r.byDir[d]!.held!) : '–'}</td>}
                <td><b>{n2(r.byDir[d]!.needed)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ul className="notes">
        {fitted && <li>{fitted}</li>}
        {r.substituted && <li>{t.substituted}</li>}
        {r.uncovered.length > 0 && <li><span className="chip warn">!</span> {fill(t.uncovered, { dirs: r.uncovered.map((d) => t.dirs[d]).join(', ') })}</li>}
        {method !== 'topOver' && r.minTopOver > 0 && <li>{fill(t.minTopOver, { n: n2(r.minTopOver) })}</li>}
        {blocked.map((d) => {
          const kn = blockingForce(mass, mu, legs, d);
          return <li key={d}>{kn > 0 ? fill(t.blockForce, { dir: t.dirs[d], kn: n2(kn) }) : `${t.dirs[d]}: ${t.frictionHolds}`}</li>;
        })}
        {over && <li><span className="chip warn">!</span> {t.overPretension}</li>}
      </ul>
    </>
  );
};
