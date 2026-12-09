import type { GrItem, Row } from './types';

/** Sample data so the dashboard works before Supabase is connected. */
export function demoData(): { rows: Row[]; gr: GrItem[] } {
  let s = 42; const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const states = ['MAHARASHTRA', 'GUJARAT', 'RAJASTHAN', 'KARNATAKA', 'MADHYA PRADESH', 'DELHI'];
  const brands: Record<string, string[]> = { ALPHA: ['KURTI', 'TOP'], BETA: ['SAREE', 'DUPATTA'], GAMMA: ['KIDS', 'LEGGING'] };
  const parties = Array.from({ length: 60 }, (_, i) => ({ name: `PARTY ${String(i + 1).padStart(2, '0')} TRADERS`, state: pick(states), w: i < 3 ? 12 : i < 10 ? 4 : 1, quit: i >= 50 && i < 56, drop: i >= 40 && i < 44 }));
  const products = Array.from({ length: 80 }, (_, i) => { const b = pick(Object.keys(brands)); return { name: `${pick(brands[b])} ${1000 + i}`, brand: b, sub: pick(brands[b]), mrp: 400 + Math.floor(rnd() * 1600), bad: i % 17 === 0, stale: i >= 70 }; });
  const rows: Row[] = []; const now = new Date(); const endY = now.getUTCFullYear(), endM = now.getUTCMonth();
  for (let k = 32; k >= 0; k--) {
    const d0 = new Date(Date.UTC(endY, endM - k, 1)); const ym = d0.toISOString().slice(0, 7);
    const idx = 32 - k, season = 1 + 0.35 * Math.sin((d0.getUTCMonth() / 12) * Math.PI * 2), growth = 1 + idx * 0.006;
    const days = k === 0 ? Math.min(now.getUTCDate(), 28) : 28;
    for (let t = 0; t < 230 * season * growth; t++) {
      const wsum = parties.reduce((a, p) => a + p.w, 0); let r = rnd() * wsum, p = parties[0];
      for (const x of parties) { r -= x.w; if (r <= 0) { p = x; break; } }
      if (p.quit && k < 4) continue; if (p.drop && k < 3 && rnd() < 0.7) continue;
      const pr = pick(products.filter((x) => !(x.stale && k < 4)));
      const qty = 5 + Math.floor(rnd() * 40); const disc = (k < 3 ? 0.30 : 0.24) + rnd() * 0.1; const net = Math.round(pr.mrp * (1 - disc));
      const date = `${ym}-${String(1 + Math.floor(rnd() * days)).padStart(2, '0')}`;
      rows.push({ date, party: p.name, state: p.state, product: pr.name, brand: pr.brand, sub: pr.sub, mrp: pr.mrp, net, qty, amt: net * qty });
      const retP = pr.bad || p.w > 10 && rnd() < 0.3 ? 0.22 : 0.025;
      if (rnd() < retP) { const rq = Math.max(1, Math.floor(qty * (0.3 + rnd() * 0.5))); rows.push({ date, party: p.name, state: p.state, product: pr.name, brand: pr.brand, sub: pr.sub, mrp: pr.mrp, net, qty: -rq, amt: -net * rq }); }
    }
  }
  const reasons: [string, string][] = [['Colour fade', 'Quality'], ['Stitching open', 'Quality'], ['Size problem', 'Size'], ['Late delivery', 'Service'], ['Wrong design sent', 'Dispatch'], ['Price issue', 'Price']];
  const gr: GrItem[] = Array.from({ length: 120 }, () => { const [reason, group] = pick(reasons); const d = new Date(Date.UTC(endY, endM, 1) - Math.floor(rnd() * 150) * 86400000); return { date: d.toISOString().slice(0, 10), party: pick(parties).name, pcs: 1 + Math.floor(rnd() * 30), reason, group, transport: pick(['VRL', 'Gati', 'Self']), dn: 'DN' + Math.floor(rnd() * 9000 + 1000) }; });
  return { rows, gr };
}
