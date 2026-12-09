import type { Cube, Fact, GrItem, Quality, Row } from './types';
import { buildInsights } from './insights';

type D = { map: Map<string, number>; list: string[] };
const mk = (): D => ({ map: new Map(), list: [] });
const id = (d: D, k: string) => {
  let i = d.map.get(k);
  if (i === undefined) { i = d.list.length; d.map.set(k, i); d.list.push(k); }
  return i;
};

/** Packs raw rows into a compact "cube": dictionary-encoded dimensions + one fact row per month/party/product/brand/sub-group/state. */
export function buildCube(rows: Row[], source: 'supabase' | 'demo', quality: Quality, gr: GrItem[], notice?: string): Cube {
  const dM = mk(), dP = mk(), dR = mk(), dB = mk(), dG = mk(), dS = mk();
  const F: Fact = { m: [], p: [], r: [], b: [], g: [], s: [], sq: [], sa: [], ma: [], rq: [], ra: [] };
  const at = new Map<string, number>();
  let latest = 0;
  for (const x of rows) {
    const ym = x.date.slice(0, 7);
    const m = id(dM, ym), p = id(dP, x.party), r = id(dR, x.product), b = id(dB, x.brand), g = id(dG, x.sub), s = id(dS, x.state);
    const k = m + '|' + p + '|' + r + '|' + b + '|' + g + '|' + s;
    let i = at.get(k);
    if (i === undefined) {
      i = F.m.length; at.set(k, i);
      F.m.push(m); F.p.push(p); F.r.push(r); F.b.push(b); F.g.push(g); F.s.push(s);
      F.sq.push(0); F.sa.push(0); F.ma.push(0); F.rq.push(0); F.ra.push(0);
    }
    if (x.qty >= 0) { F.sq[i] += x.qty; F.sa[i] += x.amt; F.ma[i] += x.mrp * x.qty; }
    else { F.rq[i] += -x.qty; F.ra[i] += -x.amt; }
    const t = Date.parse(x.date + 'T00:00:00Z');
    if (t > latest) latest = t;
  }
  let partialYm: string | null = null;
  if (latest) {
    const d = new Date(latest), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    if (d.getUTCDate() < last) partialYm = d.toISOString().slice(0, 7);
  }
  const cube: Cube = {
    generatedAt: new Date().toISOString(), latestTs: latest, partialYm, source,
    dims: { months: dM.list, parties: dP.list, products: dR.list, brands: dB.list, subgroups: dG.list, states: dS.list },
    fact: F, quality, gr, health: [], notice,
  };
  cube.health = buildInsights(cube);
  return cube;
}
