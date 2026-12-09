import type { Cube, Insight } from './types';
import { fmtInt, fyOfYm, inr, pct, pf, titleCase } from './format';

/** Business-health checks. Everything is computed on complete months only (a half-finished latest month is left out of comparisons). */
export function buildInsights(c: Cube): Insight[] {
  const D = c.dims, F = c.fact, n = F.m.length, out: Insight[] = [];
  if (!n || D.months.length < 2) return out;
  const order = D.months.map((_, i) => i).sort((a, b) => (D.months[a] < D.months[b] ? -1 : 1));
  const rank = new Int32Array(D.months.length);
  order.forEach((m, r) => { rank[m] = r; });
  const last = order.length - 1;
  const end = c.partialYm && D.months[order[last]] === c.partialYm ? last - 1 : last;
  if (end < 5) return out;
  const R = (i: number) => rank[F.m[i]];
  const acc = (key: number[], len: number, pred: (i: number) => boolean, v: (i: number) => number) => {
    const a = new Float64Array(len);
    for (let i = 0; i < n; i++) if (pred(i)) a[key[i]] += v(i);
    return a;
  };
  const inRecent = (i: number) => R(i) > end - 3 && R(i) <= end;
  const inPrior = (i: number) => R(i) > end - 6 && R(i) <= end - 3;
  const inOlder = (i: number) => R(i) > end - 12 && R(i) <= end - 3;
  const SA = (i: number) => F.sa[i], SQ = (i: number) => F.sq[i];
  const tot = (a: Float64Array) => a.reduce((x, y) => x + y, 0);
  const top = (a: Float64Array, k: number, f: (i: number) => boolean = () => true) =>
    Array.from(a.keys()).filter(f).sort((x, y) => a[y] - a[x]).slice(0, k);

  const monthLbl = (r: number) => D.months[order[r]];
  const windowTxt = `${monthLbl(end - 2)} to ${monthLbl(end)}`;

  // 1. Momentum: last 3 complete months against the 3 before
  const rec = tot(acc(F.m, D.months.length, inRecent, SA)), pri = tot(acc(F.m, D.months.length, inPrior, SA));
  if (pri > 0) {
    const ch = pct(rec - pri, pri);
    out.push({
      id: 'momentum', severity: ch <= -20 ? 'high' : ch <= -5 ? 'medium' : ch < 0 ? 'low' : 'ok',
      title: ch < 0 ? `Sales are falling: ${pf(ch)} in the last 3 months` : `Sales are growing: ${pf(ch)} in the last 3 months`,
      summary: `${inr(rec)} in ${windowTxt}, against ${inr(pri)} in the 3 months before.`,
    });
  }

  // 2. Same period, last year (financial year to date against the same months a year earlier)
  const latestFy = fyOfYm(monthLbl(end));
  const prevFy = (() => { const s = +latestFy.slice(0, 4) - 1; return s + '-' + String((s + 1) % 100).padStart(2, '0'); })();
  const moOf = (m: number) => D.months[m].slice(5, 7);
  const curMonths = new Set<string>();
  D.months.forEach((ym, m) => { if (fyOfYm(ym) === latestFy && rank[m] <= end) curMonths.add(moOf(m)); });
  const sumFy = (fy: string) => { let s = 0; for (let i = 0; i < n; i++) { const ym = D.months[F.m[i]]; if (fyOfYm(ym) === fy && rank[F.m[i]] <= end && curMonths.has(ym.slice(5, 7))) s += F.sa[i]; } return s; };
  const a1 = sumFy(latestFy), a0 = sumFy(prevFy);
  if (a0 > 0) {
    const ch = pct(a1 - a0, a0);
    out.push({
      id: 'yoy', severity: ch <= -15 ? 'high' : ch <= -3 ? 'medium' : ch < 0 ? 'low' : 'ok',
      title: `FY ${latestFy} so far is ${ch >= 0 ? 'up' : 'down'} ${pf(Math.abs(ch))} on the same months of FY ${prevFy}`,
      summary: `${inr(a1)} this year against ${inr(a0)} last year, same months only.`,
    });
  }

  // 3. Overall return rate (latest FY)
  const inFy = (i: number) => fyOfYm(D.months[F.m[i]]) === latestFy;
  const fySales = tot(acc(F.m, D.months.length, inFy, SA)), fyRet = tot(acc(F.m, D.months.length, inFy, (i) => F.ra[i]));
  const rr = pct(fyRet, fySales);
  out.push({
    id: 'returns', severity: rr >= 10 ? 'high' : rr >= 5 ? 'medium' : rr >= 3 ? 'low' : 'ok',
    title: `Return rate is ${pf(rr)} in FY ${latestFy}`,
    summary: `${inr(fyRet)} of goods came back against ${inr(fySales)} sold. ${rr >= 5 ? 'Every 1% is money that never stays in the business.' : 'This is within a healthy range.'}`,
  });

  // 4. Parties that return a lot
  const pS = acc(F.p, D.parties.length, inFy, SA), pR = acc(F.p, D.parties.length, inFy, (i) => F.ra[i]);
  const pQ = acc(F.p, D.parties.length, inFy, SQ);
  const badP = top(pR, 8, (i) => pQ[i] >= 50 && pct(pR[i], pS[i]) >= 10);
  if (badP.length) out.push({
    id: 'party-returns', severity: 'high', title: `${badP.length} large parties return 10% or more of what they buy`,
    summary: 'Parties with at least 50 pieces bought in this year. Check design, quality, or whether these orders are being pushed.',
    cols: ['Party', 'Returned', 'Return rate'], items: badP.map((i) => ({ label: D.parties[i], a: inr(pR[i]), b: pf(pct(pR[i], pS[i])) })),
  });

  // 5. Products that come back
  const rS = acc(F.r, D.products.length, inFy, SA), rR = acc(F.r, D.products.length, inFy, (i) => F.ra[i]), rQ = acc(F.r, D.products.length, inFy, SQ);
  const badR = top(rR, 8, (i) => rQ[i] >= 30 && pct(rR[i], rS[i]) >= 10);
  if (badR.length) out.push({
    id: 'product-returns', severity: 'high', title: `${badR.length} products have a return rate of 10% or more`,
    summary: 'Products with at least 30 pieces sold this year. These are the first designs to check for defects, sizing or price issues.',
    cols: ['Product', 'Returned', 'Return rate'], items: badR.map((i) => ({ label: D.products[i], a: inr(rR[i]), b: pf(pct(rR[i], rS[i])) })),
  });

  // 6. Customer concentration (last 12 complete months)
  const in12 = (i: number) => R(i) > end - 12 && R(i) <= end;
  const t12 = acc(F.p, D.parties.length, in12, SA), all12 = tot(t12);
  const t5 = top(t12, 5);
  if (all12 > 0 && t5.length) {
    const share = pct(t5.reduce((s, i) => s + t12[i], 0), all12), first = pct(t12[t5[0]], all12);
    out.push({
      id: 'concentration', severity: share >= 50 || first >= 25 ? 'high' : share >= 35 ? 'medium' : 'ok',
      title: `Top 5 parties bring ${pf(share, 0)} of sales`,
      summary: `Based on the last 12 months. ${titleCase(D.parties[t5[0]])} alone is ${pf(first)}. ${share >= 35 ? 'If one of them slows down or leaves, the whole business feels it.' : 'Sales are spread out well.'}`,
      cols: ['Party', 'Sales (12 months)', 'Share'], items: t5.map((i) => ({ label: D.parties[i], a: inr(t12[i]), b: pf(pct(t12[i], all12)) })),
    });
  }

  // 7. Lapsed parties: bought earlier in the year, nothing in the last 3 months
  const old = acc(F.p, D.parties.length, inOlder, SA), now = acc(F.p, D.parties.length, inRecent, SA);
  const lapsed = top(old, 10, (i) => old[i] > 0 && now[i] <= 0);
  const lapsedAll = Array.from(old.keys()).filter((i) => old[i] > 0 && now[i] <= 0);
  const lapsedVal = lapsedAll.reduce((s, i) => s + old[i], 0);
  if (lapsedAll.length) out.push({
    id: 'lapsed', severity: pct(lapsedVal, all12) >= 15 ? 'high' : 'medium',
    title: `${lapsedAll.length} parties have gone quiet`,
    summary: `They bought in the 9 months before ${windowTxt} but nothing since. Together they were worth ${inr(lapsedVal)}. A call from you may win them back.`,
    cols: ['Party', 'Bought before', 'Last purchase'],
    items: lapsed.map((i) => {
      let lm = -1; for (let k = 0; k < n; k++) if (F.p[k] === i && F.sa[k] > 0 && rank[F.m[k]] > lm) lm = rank[F.m[k]];
      return { label: D.parties[i], a: inr(old[i]), b: lm >= 0 ? monthLbl(lm) : '' };
    }),
  });

  // 8. Parties that are buying much less than before
  const pPrior = acc(F.p, D.parties.length, inPrior, SA);
  const priorAll = tot(pPrior);
  const drop = top(pPrior, 10, (i) => pPrior[i] >= priorAll * 0.005 && now[i] > 0 && now[i] <= pPrior[i] * 0.6);
  if (drop.length) out.push({
    id: 'declining', severity: 'medium', title: `${drop.length} important parties cut their buying by 40% or more`,
    summary: 'Compared with the 3 months before. Still buying, but much less. These are the early warnings.',
    cols: ['Party', 'Before', 'Now'], items: drop.map((i) => ({ label: D.parties[i], a: inr(pPrior[i]), b: inr(now[i]), c: pf(pct(now[i] - pPrior[i], pPrior[i]), 0) })),
  });

  // 9. Discounting against MRP
  const mrpOf = (pred: (i: number) => boolean) => { let s = 0, m = 0; for (let i = 0; i < n; i++) if (pred(i)) { s += F.sa[i]; m += F.ma[i]; } return m ? (1 - s / m) * 100 : 0; };
  const dNow = mrpOf(inRecent), dPrior = mrpOf(inPrior);
  if (dNow > 0 || dPrior > 0) {
    const worse = dNow - dPrior;
    out.push({
      id: 'discount', severity: worse >= 5 ? 'high' : worse >= 2 ? 'medium' : 'ok',
      title: `Average discount on MRP is ${pf(dNow)} (${worse >= 0 ? '+' : ''}${worse.toFixed(1)} points)`,
      summary: `Last 3 months ${pf(dNow)}, the 3 months before ${pf(dPrior)}. ${worse >= 2 ? 'You are giving away more margin than before.' : 'Discounting is steady.'}`,
    });
  }

  // 10. Products that stopped selling
  const prOld = acc(F.r, D.products.length, inOlder, SA), prNow = acc(F.r, D.products.length, inRecent, SA);
  const stale = Array.from(prOld.keys()).filter((i) => prOld[i] > 0 && prNow[i] <= 0);
  const staleVal = stale.reduce((s, i) => s + prOld[i], 0);
  if (stale.length) {
    const shown = stale.sort((a, b) => prOld[b] - prOld[a]).slice(0, 8);
    out.push({
      id: 'stale', severity: pct(staleVal, all12) >= 20 ? 'high' : 'low', title: `${stale.length} products sold earlier but not in the last 3 months`,
      summary: `They made ${inr(staleVal)} in the 9 months before. Some may be seasonal or finished; the rest may be stuck stock.`,
      cols: ['Product', 'Earlier sales'], items: shown.map((i) => ({ label: D.products[i], a: inr(prOld[i]) })),
    });
  }

  // 11. Brands that are shrinking (same months, this FY against last FY)
  const brandFy = (fy: string) => { const a = new Float64Array(D.brands.length); for (let i = 0; i < n; i++) { const ym = D.months[F.m[i]]; if (fyOfYm(ym) === fy && rank[F.m[i]] <= end && curMonths.has(ym.slice(5, 7))) a[F.b[i]] += F.sa[i]; } return a; };
  const b1 = brandFy(latestFy), b0 = brandFy(prevFy);
  const shrink = Array.from(b0.keys()).filter((i) => b0[i] >= tot(b0) * 0.03 && b1[i] <= b0[i] * 0.85).sort((x, y) => (b1[x] - b0[x]) - (b1[y] - b0[y])).slice(0, 8);
  if (shrink.length) out.push({
    id: 'brands', severity: 'medium', title: `${shrink.length} brands are down 15% or more on last year`,
    summary: 'Same months, this year against last year. Only brands that are at least 3% of last year\'s sales.',
    cols: ['Brand', 'Last year', 'This year'], items: shrink.map((i) => ({ label: D.brands[i], a: inr(b0[i]), b: inr(b1[i]), c: pf(pct(b1[i] - b0[i], b0[i]), 0) })),
  });

  // 12. State dependence
  const st = acc(F.s, D.states.length, in12, SA), stAll = tot(st), st1 = top(st, 3);
  if (stAll > 0 && st1.length) {
    const sh = pct(st[st1[0]], stAll);
    out.push({
      id: 'states', severity: sh >= 60 ? 'high' : sh >= 45 ? 'medium' : 'ok', title: `${titleCase(D.states[st1[0]])} is ${pf(sh, 0)} of sales`,
      summary: sh >= 45 ? 'Heavy dependence on one state. A local problem (weather, policy, a rival) would hit hard. Look for growth in the next states.' : 'No single state dominates.',
      cols: ['State', 'Sales (12 months)', 'Share'], items: st1.map((i) => ({ label: titleCase(D.states[i]), a: inr(st[i]), b: pf(pct(st[i], stAll)) })),
    });
  }

  // 13. Data quality
  const q = c.quality, bad = q.noDate + q.noParty + q.noProduct;
  if (bad > 0 || q.zeroQty > 0 || q.netAboveMrp > 0) out.push({
    id: 'quality', severity: pct(bad, q.total) >= 1 ? 'medium' : 'low', title: 'Some rows in the data need cleaning',
    summary: 'These rows hurt the accuracy of every report. Fix them in the source sheet.',
    cols: ['Problem', 'Rows'], items: [
      { label: 'Missing date (left out)', a: fmtInt(q.noDate) }, { label: 'Missing party (left out)', a: fmtInt(q.noParty) },
      { label: 'Missing product (left out)', a: fmtInt(q.noProduct) }, { label: 'Zero quantity (ignored)', a: fmtInt(q.zeroQty) },
      { label: 'Net rate above MRP (check price)', a: fmtInt(q.netAboveMrp) },
    ].filter((x) => x.a !== '0'),
  });

  const w = { high: 0, medium: 1, low: 2, ok: 3 };
  return out.sort((a, b) => w[a.severity] - w[b.severity]);
}
