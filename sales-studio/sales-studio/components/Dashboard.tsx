'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Cube } from '@/lib/types';
import { FYM, fmtInt, fyOfYm, inr, pct, pf, short, titleCase, ymLabel } from '@/lib/format';

type Tab = 'overview' | 'parties' | 'products' | 'yoy' | 'returns' | 'health';
type Metric = 'amt' | 'qty';
type Flt = { fys: string[]; brand: number; sub: number; st: number; party: number; prod: number; mon: number };
const NONE: Flt = { fys: [], brand: -1, sub: -1, st: -1, party: -1, prod: -1, mon: -1 };
const COLORS = ['#4f52e0', '#d9466f', '#e9a200', '#00a88a', '#9a5bd6', '#1f8f3a', '#2f95dd', '#f07a3a'];
const GRID = 'rgba(128,132,170,.25)';

function useData() {
  const [cube, setCube] = useState<Cube | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(true);
  const load = useCallback(async (force = false) => {
    setBusy(true);
    try {
      const r = await fetch('/api/data' + (force ? '?force=1' : ''));
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || 'Could not read the data');
      setCube(j); setErr('');
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  return { cube, err, busy, load };
}

export default function Dashboard() {
  const { cube, err, busy, load } = useData();
  const [tab, setTab] = useState<Tab>('overview');
  const [metric, setMetric] = useState<Metric>('amt');
  const [f, setF] = useState<Flt>(NONE);
  const [menu, setMenu] = useState(false);
  const [dark, setDark] = useState(false);

  const prep = useMemo(() => {
    if (!cube) return null;
    const mFy = cube.dims.months.map(fyOfYm);
    const fyList = Array.from(new Set(mFy)).sort();
    const mOrder = cube.dims.months.map((_, i) => i).sort((a, b) => (cube.dims.months[a] < cube.dims.months[b] ? -1 : 1));
    return { mFy, fyList, mOrder };
  }, [cube]);

  useEffect(() => { if (prep && !f.fys.length && prep.fyList.length) setF((x) => ({ ...x, fys: [prep.fyList[prep.fyList.length - 1]] })); }, [prep, f.fys.length]);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);

  const set = (p: Partial<Flt>) => setF((x) => ({ ...x, ...p }));
  const toggle = (k: 'brand' | 'sub' | 'st' | 'party' | 'prod' | 'mon', v: number) => set({ [k]: f[k] === v ? -1 : v } as Partial<Flt>);
  const go = (t: Tab) => { setTab(t); setMenu(false); window.scrollTo(0, 0); };
  const sevCount = cube ? cube.health.filter((h) => h.severity === 'high').length : 0;
  const NAV: [Tab, string][] = [['overview', 'Overview'], ['parties', 'Parties'], ['products', 'Products'], ['yoy', 'Year comparison'], ['returns', 'Goods return'], ['health', 'Business health']];

  return (
    <div className="app">
      <aside className={'side' + (menu ? ' open' : '')}>
        <div className="brand"><span className="logo">S</span><div><b>Sales Studio</b><small>Sales and returns</small></div></div>
        {NAV.filter(([t]) => t !== 'returns' || (cube && cube.gr.length > 0)).map(([t, l]) => (
          <button key={t} className="nav" aria-current={tab === t} onClick={() => go(t)}>
            {l}{t === 'health' && sevCount > 0 && <span className="bdg">{sevCount}</span>}
          </button>
        ))}
        <div className="sync"><b>{busy ? 'Reading the data…' : err ? 'Data did not load' : cube?.source === 'demo' ? 'Sample data' : 'Live data'}</b>
          {cube && <>Read {new Date(cube.generatedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}<br />
            {cube.latestTs ? 'Latest sale ' + new Date(cube.latestTs).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : ''}</>}</div>
      </aside>
      <div className="main">
        <header className="top">
          <button className="btn menu" onClick={() => setMenu(!menu)} aria-label="Menu">☰</button>
          <h1>{NAV.find((n) => n[0] === tab)?.[1]}</h1>
          <button className="btn" onClick={() => setDark(!dark)} aria-label="Change theme">{dark ? '☀' : '☾'}</button>
          <button className="btn primary" disabled={busy} onClick={() => load(true)}>{busy ? 'Reading…' : 'Refresh data'}</button>
        </header>
        <div className="wrap">
          {err && <div className="err"><b>Some data did not load.</b> {err}</div>}
          {cube?.notice && <div className="notice">{cube.notice}</div>}
          {!cube && !err && <div className="load">Reading the data. The first read can take a little while.</div>}
          {cube && prep && (
            <>
              {tab !== 'returns' && tab !== 'health' && <Filters cube={cube} fyList={prep.fyList} f={f} set={set} metric={metric} setMetric={setMetric} noFy={tab === 'yoy'} onClear={() => set({ ...NONE, fys: f.fys })} />}
              {tab === 'overview' && <Overview cube={cube} prep={prep} f={f} metric={metric} toggle={toggle} />}
              {tab === 'parties' && <Entity kind="party" cube={cube} prep={prep} f={f} metric={metric} toggle={toggle} />}
              {tab === 'products' && <Entity kind="product" cube={cube} prep={prep} f={f} metric={metric} toggle={toggle} />}
              {tab === 'yoy' && <Yoy cube={cube} prep={prep} f={f} metric={metric} />}
              {tab === 'returns' && <Returns cube={cube} />}
              {tab === 'health' && <Health cube={cube} />}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

type Prep = { mFy: string[]; fyList: string[]; mOrder: number[] };
const fv = (m: Metric) => (n: number) => (m === 'amt' ? inr(n) : fmtInt(n) + ' pcs');

function select(c: Cube, p: Prep, f: Flt, o: { fy?: boolean; mon?: boolean; party?: boolean; prod?: boolean } = {}) {
  const F = c.fact, out: number[] = [], fys = new Set(f.fys), useFy = o.fy !== false && fys.size > 0;
  for (let i = 0; i < F.m.length; i++) {
    if (useFy && !fys.has(p.mFy[F.m[i]])) continue;
    if (f.brand >= 0 && F.b[i] !== f.brand) continue;
    if (f.sub >= 0 && F.g[i] !== f.sub) continue;
    if (f.st >= 0 && F.s[i] !== f.st) continue;
    if (o.party !== false && f.party >= 0 && F.p[i] !== f.party) continue;
    if (o.prod !== false && f.prod >= 0 && F.r[i] !== f.prod) continue;
    if (o.mon !== false && f.mon >= 0 && F.m[i] !== f.mon) continue;
    out.push(i);
  }
  return out;
}
function groupBy(c: Cube, idx: number[], key: number[], len: number, m: Metric) {
  const F = c.fact, s = new Float64Array(len), r = new Float64Array(len), sv = m === 'amt' ? F.sa : F.sq, rv = m === 'amt' ? F.ra : F.rq;
  for (const i of idx) { s[key[i]] += sv[i]; r[key[i]] += rv[i]; }
  return { s, r };
}
const topIdx = (a: Float64Array, k: number) => Array.from(a.keys()).filter((i) => a[i] > 0).sort((x, y) => a[y] - a[x]).slice(0, k);

function Filters(p: { cube: Cube; fyList: string[]; f: Flt; set: (x: Partial<Flt>) => void; metric: Metric; setMetric: (m: Metric) => void; noFy: boolean; onClear: () => void }) {
  const { cube: c, f } = p, D = c.dims;
  const sel = (label: string, key: 'brand' | 'sub' | 'st', list: string[], fmt: (s: string) => string = (s) => s) => (
    <div className="field"><label>{label}</label>
      <select value={f[key]} onChange={(e) => p.set({ [key]: +e.target.value } as Partial<Flt>)}>
        <option value={-1}>All</option>
        {list.map((x, i) => [x, i] as const).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([x, i]) => <option key={i} value={i}>{fmt(x)}</option>)}
      </select></div>
  );
  const chips: [string, string, () => void][] = [];
  if (f.mon >= 0) chips.push(['Month: ' + ymLabel(D.months[f.mon]), 'mon', () => p.set({ mon: -1 })]);
  if (f.party >= 0) chips.push(['Party: ' + D.parties[f.party], 'party', () => p.set({ party: -1 })]);
  if (f.prod >= 0) chips.push(['Product: ' + D.products[f.prod], 'prod', () => p.set({ prod: -1 })]);
  return (
    <div className="filters">
      {!p.noFy && <div className="field"><label>Financial year</label><div className="chips">
        <button className="chip" aria-pressed={f.fys.length === p.fyList.length} onClick={() => p.set({ fys: p.fyList })}>All years</button>
        {p.fyList.map((y) => <button key={y} className="chip" aria-pressed={f.fys.includes(y)} onClick={() => p.set({ fys: f.fys.includes(y) ? f.fys.filter((z) => z !== y) : [...f.fys, y] })}>{y}</button>)}
      </div></div>}
      {sel('Brand', 'brand', D.brands)}{sel('Sub-group', 'sub', D.subgroups)}{sel('State', 'st', D.states, titleCase)}
      <div className="field"><label>Measure</label><div className="chips">
        <button className="chip" aria-pressed={p.metric === 'amt'} onClick={() => p.setMetric('amt')}>Amount</button>
        <button className="chip" aria-pressed={p.metric === 'qty'} onClick={() => p.setMetric('qty')}>Pieces</button></div></div>
      <button className="btn" onClick={p.onClear}>Clear filters</button>
      {chips.length > 0 && <div className="chips">{chips.map(([l, k, fn]) => <button key={k} className="chip x" onClick={fn}>{l} ✕</button>)}</div>}
    </div>
  );
}

function Kpi({ t, v, s }: { t: string; v: string; s?: string }) { return <div className="kpi"><small>{t}</small><b>{v}</b>{s && <span>{s}</span>}</div>; }
const Tip = (m: Metric) => ({ formatter: (v: any, n: any) => [typeof v === 'number' && n === 'Return rate' ? pf(v) : fv(m)(+v), n], contentStyle: { borderRadius: 10, border: '1px solid #d6d9e7', fontSize: 12 } });

function HBars({ items, m, onPick, color = COLORS[0] }: { items: { k: number; n: string; v: number }[]; m: Metric; onPick?: (k: number) => void; color?: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={items} layout="vertical" margin={{ left: 8, right: 18 }}>
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" tickFormatter={short} tick={{ fontSize: 11 }} />
        <YAxis type="category" dataKey="n" width={140} tick={{ fontSize: 11 }} interval={0} tickFormatter={(s: string) => (s.length > 20 ? s.slice(0, 19) + '…' : s)} />
        <Tooltip {...Tip(m)} cursor={{ fill: 'rgba(128,132,170,.12)' }} />
        <Bar dataKey="v" name="Sales" fill={color} radius={[0, 5, 5, 0]} cursor={onPick ? 'pointer' : undefined} onClick={(d: any) => onPick && onPick(d.k)} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Overview({ cube: c, prep, f, metric, toggle }: { cube: Cube; prep: Prep; f: Flt; metric: Metric; toggle: (k: any, v: number) => void }) {
  const D = c.dims, F = c.fact, fmt = fv(metric);
  const sel = useMemo(() => select(c, prep, f), [c, prep, f]);
  const selAllMon = useMemo(() => select(c, prep, f, { mon: false }), [c, prep, f]);
  const tot = useMemo(() => { const g = groupBy(c, sel, F.m, D.months.length, metric); return { s: g.s.reduce((a, b) => a + b, 0), r: g.r.reduce((a, b) => a + b, 0) }; }, [c, sel, F.m, D.months.length, metric]);
  const parties = useMemo(() => { const g = groupBy(c, sel, F.p, D.parties.length, metric); return g.s.filter((x) => x > 0).length; }, [c, sel, F.p, D.parties.length, metric]);
  const trend = useMemo(() => {
    const g = groupBy(c, selAllMon, F.m, D.months.length, metric);
    return prep.mOrder.filter((m) => g.s[m] || g.r[m]).map((m) => ({ mi: m, name: ymLabel(D.months[m]), Sales: g.s[m], Returns: g.r[m], 'Return rate': pct(g.r[m], g.s[m]) }));
  }, [c, selAllMon, prep, metric, F.m, D.months]);
  const dimTop = (key: number[], len: number, names: string[], k: number, fmtN: (s: string) => string = (s) => s) => { const g = groupBy(c, sel, key, len, metric); return topIdx(g.s, k).map((i) => ({ k: i, n: fmtN(names[i]), v: g.s[i] })); };
  const brands = useMemo(() => dimTop(F.b, D.brands.length, D.brands, 8), [sel, metric]); // eslint-disable-line
  const subs = useMemo(() => dimTop(F.g, D.subgroups.length, D.subgroups, 10), [sel, metric]); // eslint-disable-line
  const states = useMemo(() => dimTop(F.s, D.states.length, D.states, 10, titleCase), [sel, metric]); // eslint-disable-line
  const bTot = brands.reduce((a, b) => a + b.v, 0) || 1;
  return (
    <>
      <div className="kpis">
        <Kpi t="Sales" v={fmt(tot.s)} /><Kpi t="Returns" v={fmt(tot.r)} s="Goods that came back" /><Kpi t="Net sales" v={fmt(tot.s - tot.r)} />
        <Kpi t="Return rate" v={pf(pct(tot.r, tot.s))} s={pct(tot.r, tot.s) >= 10 ? 'High: 10% or more' : 'Returns as % of sales'} /><Kpi t="Active parties" v={fmtInt(parties)} />
      </div>
      <div className="grid">
        <div className="card s8"><h3>Sales and returns by month</h3><div className="sub">Click a month to show only that month.</div>
          <div className="chart"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={trend} onClick={(e: any) => e?.activePayload?.[0] && toggle('mon', e.activePayload[0].payload.mi)}>
            <CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tickFormatter={short} tick={{ fontSize: 11 }} />
            <Tooltip {...Tip(metric)} /><Legend />
            <Bar dataKey="Sales" fill={COLORS[0]} radius={[5, 5, 0, 0]} cursor="pointer">{trend.map((t) => <Cell key={t.mi} fill={f.mon >= 0 && f.mon !== t.mi ? 'rgba(79,82,224,.3)' : COLORS[0]} />)}</Bar>
            <Bar dataKey="Returns" fill={COLORS[1]} radius={[5, 5, 0, 0]} />
          </ComposedChart></ResponsiveContainer></div></div>
        <div className="card s4"><h3>Brand mix</h3><div className="sub">Share of sales. Click a brand to filter.</div>
          <div className="mix">{brands.map((b, i) => <button key={b.k} onClick={() => toggle('brand', b.k)}><span style={{ fontWeight: f.brand === b.k ? 700 : 500 }}>{b.n}</span><span>{pf(pct(b.v, bTot), 0)} · {short(b.v)}</span><span className="bar"><i style={{ width: pct(b.v, bTot) + '%', background: COLORS[i % 8] }} /></span></button>)}</div></div>
        <div className="card s4"><h3>Return rate by month</h3><div className="sub">Returns as a percent of sales.</div>
          <div className="chart sm"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={trend}><CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey="name" tick={{ fontSize: 10 }} /><YAxis tickFormatter={(v) => v + '%'} tick={{ fontSize: 11 }} />
            <Tooltip {...Tip(metric)} /><Line dataKey="Return rate" stroke={COLORS[1]} strokeWidth={2} dot={false} /></ComposedChart></ResponsiveContainer></div></div>
        <div className="card s4"><h3>Top sub-groups</h3><div className="sub">Click a bar to filter.</div><div className="chart sm"><HBars items={subs} m={metric} onPick={(k) => toggle('sub', k)} /></div></div>
        <div className="card s4"><h3>Top states</h3><div className="sub">Click a bar to filter.</div><div className="chart sm"><HBars items={states} m={metric} onPick={(k) => toggle('st', k)} color={COLORS[3]} /></div></div>
      </div>
    </>
  );
}

function Entity({ kind, cube: c, prep, f, metric, toggle }: { kind: 'party' | 'product'; cube: Cube; prep: Prep; f: Flt; metric: Metric; toggle: (k: any, v: number) => void }) {
  const D = c.dims, F = c.fact, fmt = fv(metric), isP = kind === 'party';
  const key = isP ? F.p : F.r, names = isP ? D.parties : D.products;
  const sel = useMemo(() => select(c, prep, f, isP ? { party: false } : { prod: false }), [c, prep, f, isP]);
  const g = useMemo(() => groupBy(c, sel, key, names.length, metric), [c, sel, key, names.length, metric]);
  const top = useMemo(() => topIdx(g.s, 10).map((i) => ({ k: i, n: names[i], v: g.s[i] })), [g, names]);
  const rows = useMemo(() => Array.from(names.keys()).filter((i) => g.s[i] || g.r[i]).map((i) => ({ k: i, n: names[i], s: g.s[i], r: g.r[i], rate: pct(g.r[i], g.s[i]) })), [g, names]);
  const total = rows.reduce((a, b) => a + b.s, 0) || 1;
  const active = isP ? f.party : f.prod;
  return (
    <div className="grid">
      <div className="card"><h3>Top 10 {isP ? 'parties' : 'products'}</h3><div className="sub">Click a bar to show only that {kind} (it also filters the Overview).</div>
        <div className="chart"><HBars items={top} m={metric} onPick={(k) => toggle(isP ? 'party' : 'prod', k)} /></div></div>
      <div className="card"><h3>All {isP ? 'parties' : 'products'}</h3><div className="sub">A return rate of 10% or more is marked red. Click a row to filter. {active >= 0 && <b>Filtered: {names[active]}</b>}</div>
        <SortTable rows={rows} total={total} fmt={fmt} onPick={(k) => toggle(isP ? 'party' : 'prod', k)} active={active} label={isP ? 'Party' : 'Product'} /></div>
    </div>
  );
}

function SortTable({ rows, total, fmt, onPick, active, label }: { rows: { k: number; n: string; s: number; r: number; rate: number }[]; total: number; fmt: (n: number) => string; onPick: (k: number) => void; active: number; label: string }) {
  const [q, setQ] = useState(''), [k, setK] = useState<'s' | 'r' | 'rate' | 'n'>('s'), [dir, setDir] = useState(-1), [lim, setLim] = useState(50);
  const list = useMemo(() => rows.filter((r) => r.n.toLowerCase().includes(q.toLowerCase())).sort((a, b) => (k === 'n' ? a.n.localeCompare(b.n) * dir : (a[k] - b[k]) * dir)), [rows, q, k, dir]);
  const th = (key: typeof k, l: string) => <th onClick={() => { if (k === key) setDir(-dir); else { setK(key); setDir(key === 'n' ? 1 : -1); } }}>{l}{k === key ? (dir < 0 ? ' ↓' : ' ↑') : ''}</th>;
  return (
    <>
      <input type="search" placeholder={'Search ' + label.toLowerCase()} value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />
      <div className="tblw"><table><thead><tr>{th('n', label)}{th('s', 'Sales')}{th('r', 'Returns')}{th('rate', 'Return rate')}<th>Share</th></tr></thead>
        <tbody>{list.slice(0, lim).map((r) => <tr key={r.k} className="click" onClick={() => onPick(r.k)} style={active === r.k ? { background: 'var(--accent-weak)' } : undefined}>
          <td>{r.n}</td><td>{fmt(r.s)}</td><td>{fmt(r.r)}</td><td className={r.rate >= 10 ? 'hi' : ''}>{pf(r.rate)}</td><td>{pf(pct(r.s, total))}</td></tr>)}</tbody></table></div>
      {list.length > lim && <button className="btn" style={{ marginTop: 10 }} onClick={() => setLim(lim + 100)}>Show more ({list.length - lim} left)</button>}
    </>
  );
}

function Yoy({ cube: c, prep, f, metric }: { cube: Cube; prep: Prep; f: Flt; metric: Metric }) {
  const D = c.dims, F = c.fact, fmt = fv(metric), L = prep.fyList;
  const [a, setA] = useState(L[L.length - 1] || ''), [b, setB] = useState(L[L.length - 2] || L[0] || '');
  const sel = useMemo(() => select(c, prep, f, { fy: false, mon: false }), [c, prep, f]);
  const calc = useMemo(() => {
    const pos = (m: number) => (+D.months[m].slice(5, 7) + 8) % 12;
    const has = (fy: string) => { const s = new Set<number>(); D.months.forEach((ym, m) => { if (prep.mFy[m] === fy) s.add(pos(m)); }); return s; };
    const pa = has(a), pb = has(b), partial = c.partialYm ? D.months.indexOf(c.partialYm) : -1;
    const ok = new Set(Array.from(pa).filter((x) => pb.has(x) && !(partial >= 0 && pos(partial) === x)));
    const mine = (fy: string) => sel.filter((i) => prep.mFy[F.m[i]] === fy && ok.has(pos(F.m[i])));
    const A = mine(a), B = mine(b), sv = metric === 'amt' ? F.sa : F.sq, rv = metric === 'amt' ? F.ra : F.rq;
    const sum = (idx: number[], v: number[]) => idx.reduce((s, i) => s + v[i], 0);
    const monthly = FYM.map((n, p) => ({ n, p, [a]: A.filter((i) => pos(F.m[i]) === p).reduce((s, i) => s + sv[i], 0), [b]: B.filter((i) => pos(F.m[i]) === p).reduce((s, i) => s + sv[i], 0) })).filter((x) => ok.has(x.p));
    const dim = (key: number[], len: number, names: string[]) => { const ga = groupBy(c, A, key, len, metric).s, gb = groupBy(c, B, key, len, metric).s; return Array.from(names.keys()).filter((i) => ga[i] || gb[i]).map((i) => ({ k: i, n: names[i], a: ga[i], b: gb[i], d: ga[i] - gb[i] })); };
    return { months: ok.size, sA: sum(A, sv), sB: sum(B, sv), rA: sum(A, rv), rB: sum(B, rv), monthly, brands: dim(F.b, D.brands.length, D.brands).sort((x, y) => y.a - x.a), prods: dim(F.r, D.products.length, D.products).sort((x, y) => y.a - x.a).slice(0, 15), parties: dim(F.p, D.parties.length, D.parties).sort((x, y) => x.d - y.d) };
  }, [c, prep, sel, a, b, metric, D, F]);
  const ch = (x: number, y: number) => <span className={x >= y ? 'up' : 'dn'}>{y ? (x >= y ? '+' : '') + pf(pct(x - y, y)) : '—'}</span>;
  const cmpTable = (title: string, rows: { n: string; a: number; b: number }[]) => (
    <div className="card s6"><h3>{title}</h3><div className="tblw" style={{ maxHeight: 360 }}><table><thead><tr><th>Name</th><th>{a}</th><th>{b}</th><th>Change</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={r.n}><td>{r.n}</td><td>{fmt(r.a)}</td><td>{fmt(r.b)}</td><td>{ch(r.a, r.b)}</td></tr>)}</tbody></table></div></div>
  );
  if (L.length < 2) return <div className="card">You need at least two financial years of data to compare.</div>;
  return (
    <>
      <div className="filters"><div className="field"><label>Year</label><select value={a} onChange={(e) => setA(e.target.value)}>{L.map((y) => <option key={y}>{y}</option>)}</select></div>
        <div className="field"><label>Compared with</label><select value={b} onChange={(e) => setB(e.target.value)}>{L.map((y) => <option key={y}>{y}</option>)}</select></div>
        <span style={{ color: 'var(--muted)', alignSelf: 'center' }}>{calc.months ? `Only the ${calc.months} months that have complete data in both years are used, so the comparison is fair.` : 'These two years have no months in common.'}</span></div>
      <div className="kpis"><Kpi t={'Sales ' + a} v={fmt(calc.sA)} s={calc.sB ? (calc.sA >= calc.sB ? '▲ ' : '▼ ') + pf(Math.abs(pct(calc.sA - calc.sB, calc.sB))) + ' vs ' + b : undefined} /><Kpi t={'Sales ' + b} v={fmt(calc.sB)} />
        <Kpi t={'Return rate ' + a} v={pf(pct(calc.rA, calc.sA))} s={'was ' + pf(pct(calc.rB, calc.sB)) + ' in ' + b} /><Kpi t="Net sales change" v={fmt(calc.sA - calc.rA - (calc.sB - calc.rB))} /></div>
      <div className="grid">
        <div className="card"><h3>By month</h3><div className="sub">April to March.</div><div className="chart"><ResponsiveContainer width="100%" height="100%"><BarChart data={calc.monthly}><CartesianGrid vertical={false} stroke={GRID} /><XAxis dataKey="n" /><YAxis tickFormatter={short} tick={{ fontSize: 11 }} /><Tooltip {...Tip(metric)} /><Legend />
          <Bar dataKey={b} fill="#b8bbe8" radius={[5, 5, 0, 0]} /><Bar dataKey={a} fill={COLORS[0]} radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div></div>
        {cmpTable('Brands', calc.brands)}{cmpTable('Top 15 products of ' + a, calc.prods)}
        {cmpTable('Parties that grew the most', [...calc.parties].reverse().slice(0, 10))}{cmpTable('Parties that dropped the most', calc.parties.slice(0, 10))}
      </div>
    </>
  );
}

function Returns({ cube: c }: { cube: Cube }) {
  const [grp, setGrp] = useState('');
  const groups = Array.from(new Set(c.gr.map((x) => x.group))).sort();
  const rows = c.gr.filter((x) => !grp || x.group === grp);
  const by = (k: 'reason' | 'party') => { const m = new Map<string, number>(); rows.forEach((x) => m.set(x[k], (m.get(x[k]) || 0) + x.pcs)); return Array.from(m, ([n, v], k2) => ({ k: k2, n, v })).sort((x, y) => y.v - x.v).slice(0, 10); };
  const tot = rows.reduce((s, x) => s + x.pcs, 0);
  return (
    <>
      <div className="filters"><div className="field"><label>Reason group</label><select value={grp} onChange={(e) => setGrp(e.target.value)}><option value="">All groups</option>{groups.map((g) => <option key={g}>{g}</option>)}</select></div></div>
      <div className="kpis"><Kpi t="Pieces returned" v={fmtInt(tot)} /><Kpi t="Entries" v={fmtInt(rows.length)} /><Kpi t="Parties" v={fmtInt(new Set(rows.map((x) => x.party)).size)} /></div>
      <div className="grid">
        <div className="card s6"><h3>Pieces by reason</h3><div className="chart"><HBars items={by('reason')} m="qty" color={COLORS[1]} /></div></div>
        <div className="card s6"><h3>Top 10 parties by returned pieces</h3><div className="chart"><HBars items={by('party')} m="qty" /></div></div>
        <div className="card"><h3>Goods return entries</h3><div className="tblw"><table><thead><tr><th>Date</th><th>Party</th><th>Pieces</th><th>Reason</th><th>Group</th><th>Transport</th><th>DN</th></tr></thead>
          <tbody>{[...rows].sort((x, y) => (x.date < y.date ? 1 : -1)).slice(0, 300).map((x, i) => <tr key={i}><td>{x.date}</td><td>{x.party}</td><td>{x.pcs}</td><td>{x.reason}</td><td>{x.group}</td><td>{x.transport}</td><td>{x.dn}</td></tr>)}</tbody></table></div></div>
      </div>
    </>
  );
}

function Health({ cube: c }: { cube: Cube }) {
  const H = c.health, n = (s: string) => H.filter((h) => h.severity === s).length;
  const LBL = { high: 'Needs action', medium: 'Watch closely', low: 'Minor', ok: 'Looks good' };
  if (!H.length) return <div className="card">Not enough data yet. At least 6 months of sales are needed to find problems.</div>;
  return (
    <>
      <p className="lead">Automatic check of your sales data. Worst problems come first. All comparisons use complete months only.</p>
      <div className="kpis"><Kpi t="Needs action" v={String(n('high'))} /><Kpi t="Watch closely" v={String(n('medium'))} /><Kpi t="Minor" v={String(n('low'))} /><Kpi t="Looks good" v={String(n('ok'))} /></div>
      {H.map((h) => (
        <div key={h.id} className={'insight ' + h.severity}>
          <span className={'tag ' + h.severity}>{LBL[h.severity]}</span>
          <h3>{h.title}</h3><p>{h.summary}</p>
          {h.items && h.cols && <div className="tblw" style={{ maxHeight: 340 }}><table><thead><tr>{h.cols.map((x) => <th key={x}>{x}</th>)}</tr></thead>
            <tbody>{h.items.map((it, i) => <tr key={i}><td>{it.label}</td><td>{it.a}</td>{h.cols && h.cols.length > 2 && <td>{it.b}{it.c ? ` (${it.c})` : ''}</td>}</tr>)}</tbody></table></div>}
        </div>
      ))}
    </>
  );
}
