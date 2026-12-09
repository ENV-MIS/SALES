import { createClient } from '@supabase/supabase-js';
import { buildCube } from './cube';
import { demoData } from './demo';
import type { Cube, GrItem, Quality, Row } from './types';

const num = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const txt = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');
/** Accepts 2026-04-30, 30/04/2026, 30-04-2026 and full timestamps. Returns YYYY-MM-DD or ''. */
export function parseDate(v: unknown): string {
  const s = txt(v); if (!s) return '';
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const t = Date.parse(s); return Number.isNaN(t) ? '' : new Date(t).toISOString().slice(0, 10);
}
const up = (r: Record<string, unknown>) => { const o: Record<string, unknown> = {}; for (const k of Object.keys(r)) o[k.toUpperCase()] = r[k]; return o; };

async function fetchAll(db: any, table: string, orderCol?: string) {
  const out: Record<string, unknown>[] = []; const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    let q = db.from(table).select('*').range(from, from + PAGE - 1);
    if (orderCol) q = q.order(orderCol, { ascending: true });
    const { data, error } = await q;
    if (error) throw new Error(`${table}: ${error.message}`);
    if (!data || !data.length) break;
    out.push(...(data as Record<string, unknown>[]));
    if (data.length < PAGE) break;
  }
  return out;
}

export async function getCube(): Promise<Cube> {
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  const q: Quality = { total: 0, used: 0, noDate: 0, noParty: 0, noProduct: 0, zeroQty: 0, netAboveMrp: 0 };
  if (!url || !key) {
    const d = demoData();
    q.total = q.used = d.rows.length;
    return buildCube(d.rows, 'demo', q, d.gr, 'Showing sample data. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Vercel to see your own sales.');
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  const tables = (process.env.SALES_TABLES || 'sales').split(',').map((s) => s.trim()).filter(Boolean);
  const order = process.env.SALES_ORDER_COLUMN || undefined;
  const rows: Row[] = [];
  for (const t of tables) {
    for (const raw of await fetchAll(db, t, order)) {
      const r = up(raw); q.total++;
      const date = parseDate(r.TR_DT), party = txt(r.PARTY_NM), product = txt(r.PRODUCT);
      if (!date) { q.noDate++; continue; }
      if (!party) { q.noParty++; continue; }
      if (!product) { q.noProduct++; continue; }
      const qty = num(r.QTY); if (qty === 0) { q.zeroQty++; continue; }
      const mrp = num(r.MRP_RATE), net = num(r.NETRATE); if (mrp > 0 && net > mrp * 1.001) q.netAboveMrp++;
      const amt = r.TAXABLEAMT !== null && r.TAXABLEAMT !== undefined && r.TAXABLEAMT !== '' ? num(r.TAXABLEAMT) : net * qty;
      rows.push({ date, party, product, qty, mrp, net, amt: qty < 0 ? -Math.abs(amt) : Math.abs(amt), state: txt(r.STATE_NM) || 'UNKNOWN', brand: txt(r.PBRAND_NM) || 'UNKNOWN', sub: txt(r.PSUBGROUP_NM) || 'UNKNOWN' });
      q.used++;
    }
  }
  const gr: GrItem[] = [];
  try {
    for (const raw of await fetchAll(db, process.env.GR_TABLE || 'goods_returns')) {
      const r = up(raw), date = parseDate(r.DATE ?? r.GR_DATE ?? r.TR_DT); if (!date) continue;
      const reason = txt(r.REASON) || 'Not given';
      gr.push({ date, party: txt(r.PARTY ?? r.PARTY_NM), pcs: num(r.PCS ?? r.QTY), reason, group: txt(r.REASON_GROUP ?? r.GROUP) || reason, transport: txt(r.TRANSPORT), dn: txt(r.DN) });
    }
  } catch { /* the goods-return table is optional */ }
  return buildCube(rows, 'supabase', q, gr);
}
