import { createClient } from '@supabase/supabase-js';
import { buildCube } from './cube';
import { demoData } from './demo';
import type { Cube, GrItem, Quality, Row } from './types';

/**
 * Where the data comes from (first one that is configured wins):
 *  1. Google Sheets, read directly with an API key (no Apps Script):  GOOGLE_API_KEY + SHEET_ID
 *  2. Supabase:                                                        SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
 *  3. Built-in sample data.
 */

const num = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
const txt = (v: unknown) => String(v ?? '').trim().replace(/\s+/g, ' ');
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Accepts 2026-04-30, 30/04/2026, 30-04-2026, timestamps, and Google Sheets date serial numbers. Returns YYYY-MM-DD or ''. */
export function parseDate(v: unknown): string {
  if (typeof v === 'number') return v > 20000 && v < 80000 ? iso(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000) : '';
  const s = txt(v); if (!s) return '';
  if (/^\d{5}$/.test(s)) return parseDate(+s);
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const t = Date.parse(s); return Number.isNaN(t) ? '' : iso(t);
}
const up = (r: Record<string, unknown>) => { const o: Record<string, unknown> = {}; for (const k of Object.keys(r)) o[k.toUpperCase()] = r[k]; return o; };

/** The 12 columns of the master sheet, in the order your QUERY returns them. Used when the sheet has no header row. */
const COLS = ['TR_DT', 'PARTY_NM', 'STATE_NM', 'PRODUCT', 'COLOR', 'SIZE', 'PBRAND_NM', 'PSUBGROUP_NM', 'MRP_RATE', 'NETRATE', 'QTY', 'TAXABLEAMT'];

/** Turns sheet rows (array of arrays) into records. Uses the header row if there is one, otherwise the fixed column order. */
export function recordsFromValues(values: unknown[][]): Record<string, unknown>[] {
  if (!values.length) return [];
  const head = values[0].map((h) => txt(h).toUpperCase().replace(/\s+/g, '_'));
  const hasHeader = head.filter((h) => COLS.includes(h)).length >= 4;
  const keys = hasHeader ? head : COLS, body = hasHeader ? values.slice(1) : values;
  return body.map((row) => { const o: Record<string, unknown> = {}; keys.forEach((k, i) => { if (k) o[k] = row[i]; }); return o; });
}

/** First non-empty value among several possible column names. */
const pick = (r: Record<string, unknown>, ...names: string[]) => { for (const n of names) { const v = r[n]; if (v !== undefined && v !== null && v !== '') return v; } return undefined; };

/** Cleans one raw record into a Row and keeps the data-quality counters. Understands both the sheet column names and the Supabase `sales_lines` names. */
function addRow(raw: Record<string, unknown>, rows: Row[], q: Quality) {
  const r = up(raw); q.total++;
  const date = parseDate(pick(r, 'TR_DT', 'TXN_DATE', 'DATE', 'INVOICE_DATE', 'BILL_DATE'));
  const party = txt(pick(r, 'PARTY_NM', 'PARTY_NAME', 'PARTY', 'CUSTOMER_NAME', 'CUSTOMER'));
  const product = txt(pick(r, 'PRODUCT', 'PRODUCT_NAME', 'ITEM_NAME', 'ITEM', 'DESIGN'));
  if (!date) { q.noDate++; return; }
  if (!party) { q.noParty++; return; }
  if (!product) { q.noProduct++; return; }
  let qty = num(pick(r, 'QTY', 'QUANTITY', 'PCS')); if (qty === 0) { q.zeroQty++; return; }
  const mrp = num(pick(r, 'MRP_RATE', 'MRP')), net = num(pick(r, 'NETRATE', 'NET_RATE', 'RATE')); if (mrp > 0 && net > mrp * 1.001) q.netAboveMrp++;
  const rawAmt = pick(r, 'TAXABLEAMT', 'TAXABLE_AMT', 'TAXABLE_AMOUNT', 'TAXABLEAMOUNT', 'NET_AMOUNT', 'AMOUNT');
  let amt = rawAmt !== undefined ? num(rawAmt) : net * qty;
  // A "doc_kind" column (SALE / RETURN ...) decides sales or return; otherwise a negative quantity means a return.
  const kind = txt(r.DOC_KIND).toUpperCase();
  const isRet = kind ? /RETURN|CREDIT|^SR$|^CN$/.test(kind) : qty < 0;
  if (kind && !isRet && !/SALE|INVOICE|^SL$/.test(kind)) return; // some other document type: ignore
  qty = isRet ? -Math.abs(qty) : Math.abs(qty); amt = isRet ? -Math.abs(amt) : Math.abs(amt);
  rows.push({ date, party, product, qty, mrp, net, amt, state: txt(pick(r, 'STATE_NM', 'STATE_NAME', 'STATE')) || 'UNKNOWN', brand: txt(pick(r, 'PBRAND_NM', 'BRAND_NAME', 'BRAND')) || 'UNKNOWN', sub: txt(pick(r, 'PSUBGROUP_NM', 'SUBGROUP_NAME', 'SUB_GROUP', 'SUBGROUP')) || 'UNKNOWN' });
  q.used++;
}

/* ---------------- Google Sheets (API key) ---------------- */
const G = 'https://sheets.googleapis.com/v4/spreadsheets/';
async function gget(url: string) {
  const res = await fetch(url, { cache: 'no-store' });
  const j: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = j?.error?.message || res.statusText;
    const hint = res.status === 403 || res.status === 404 ? ' Make sure the sheet is shared as "Anyone with the link can view", the Google Sheets API is enabled for your key, and SHEET_ID is correct.' : '';
    throw new Error(`Google Sheets: ${msg}.${hint}`);
  }
  return j;
}
async function sheetValues(id: string, key: string, tab?: string, gid?: string): Promise<unknown[][]> {
  let title = tab;
  if (!title) {
    const meta = await gget(`${G}${id}?fields=sheets.properties(sheetId,title)&key=${key}`);
    const all: any[] = meta.sheets || [];
    const s = gid ? all.find((x) => String(x.properties.sheetId) === gid) : all[0];
    if (!s) throw new Error(`Google Sheets: no tab with gid ${gid} in this spreadsheet.`);
    title = s.properties.title as string;
  }
  const range = encodeURIComponent(`'${title.replace(/'/g, "''")}'`);
  const j = await gget(`${G}${id}/values/${range}?majorDimension=ROWS&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER&key=${key}`);
  return (j.values || []) as unknown[][];
}

async function fromSheets(id: string, key: string, q: Quality): Promise<{ rows: Row[]; gr: GrItem[] }> {
  const rows: Row[] = [];
  const tabs = (process.env.SHEET_TAB || '').split(',').map((s) => s.trim()).filter(Boolean);
  const jobs = tabs.length ? tabs.map((t) => sheetValues(id, key, t)) : [sheetValues(id, key, undefined, process.env.SHEET_GID)];
  for (const values of await Promise.all(jobs)) for (const rec of recordsFromValues(values)) addRow(rec, rows, q);

  // Goods return sheet (optional). Column order: date, party, pcs, reason, group, transport, DN number
  const gr: GrItem[] = [];
  const grTab = process.env.GR_SHEET_TAB, grGid = process.env.GR_SHEET_GID;
  if (grTab || grGid) {
    try {
      const v = await sheetValues(process.env.GR_SHEET_ID || id, key, grTab, grGid);
      for (const r of v) {
        const date = parseDate(r[0]); if (!date) continue;
        const reason = txt(r[3]) || 'Not given';
        gr.push({ date, party: txt(r[1]), pcs: num(r[2]), reason, group: txt(r[4]) || reason, transport: txt(r[5]), dn: txt(r[6]) });
      }
    } catch { /* the goods-return sheet is optional */ }
  }
  return { rows, gr };
}

/* ---------------- Supabase ---------------- */
async function fetchAll(db: any, table: string, orderCol?: string) {
  const PAGE = 1000, BATCH = 8, order = orderCol || 'id';
  const head = await db.from(table).select('*', { count: 'exact', head: true });
  if (head.error) throw new Error(`${table}: ${head.error.message}`);
  const pages = Math.ceil((head.count ?? 0) / PAGE), out: Record<string, unknown>[] = [];
  const one = async (p: number) => {
    const rng = [p * PAGE, p * PAGE + PAGE - 1] as const;
    let res = await db.from(table).select('*').order(order, { ascending: true }).range(rng[0], rng[1]);
    if (res.error && /column/i.test(res.error.message)) res = await db.from(table).select('*').range(rng[0], rng[1]); // table has no such column to sort by
    if (res.error) throw new Error(`${table}: ${res.error.message}`);
    return (res.data || []) as Record<string, unknown>[];
  };
  for (let b = 0; b < pages; b += BATCH) {
    const jobs: Promise<Record<string, unknown>[]>[] = [];
    for (let p = b; p < Math.min(pages, b + BATCH); p++) jobs.push(one(p));
    for (const part of await Promise.all(jobs)) out.push(...part);
  }
  return out;
}
async function fromSupabase(url: string, key: string, q: Quality): Promise<{ rows: Row[]; gr: GrItem[]; cols: string[] }> {
  const db = createClient(url, key, { auth: { persistSession: false } });
  const tables = (process.env.SALES_TABLES || 'sales').split(',').map((s) => s.trim()).filter(Boolean);
  const order = process.env.SALES_ORDER_COLUMN || undefined;
  const rows: Row[] = [], cols: string[] = [];
  for (const t of tables) { const raws = await fetchAll(db, t, order); if (raws.length && !cols.length) cols.push(...Object.keys(raws[0])); for (const raw of raws) addRow(raw, rows, q); }
  const gr: GrItem[] = [];
  try {
    for (const raw of await fetchAll(db, process.env.GR_TABLE || 'goods_returns')) {
      const r = up(raw), date = parseDate(r.DATE ?? r.GR_DATE ?? r.TR_DT); if (!date) continue;
      const reason = txt(r.REASON) || 'Not given';
      gr.push({ date, party: txt(r.PARTY ?? r.PARTY_NM), pcs: num(r.PCS ?? r.QTY), reason, group: txt(r.REASON_GROUP ?? r.GROUP) || reason, transport: txt(r.TRANSPORT), dn: txt(r.DN) });
    }
  } catch { /* the goods-return table is optional */ }
  return { rows, gr, cols };
}

export async function getCube(): Promise<Cube> {
  const q: Quality = { total: 0, used: 0, noDate: 0, noParty: 0, noProduct: 0, zeroQty: 0, netAboveMrp: 0 };
  const gKey = process.env.GOOGLE_API_KEY, sheetId = process.env.SHEET_ID;
  // DATA_SUPABASE_* win over SUPABASE_*, so a Vercel integration's own (empty) database can be overridden.
  const sbUrl = process.env.DATA_SUPABASE_URL || process.env.SUPABASE_URL;
  const sbKey = process.env.DATA_SUPABASE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  // Any non-demo source is labelled 'supabase' internally; the label only decides "live data" vs "sample data".
  if (gKey && sheetId) { const d = await fromSheets(sheetId, gKey, q); return buildCube(d.rows, 'supabase', q, d.gr); }
  if (sbUrl && sbKey) {
    const d = await fromSupabase(sbUrl, sbKey, q);
    let notice: string | undefined;
    if (!d.rows.length) {
      let host = sbUrl; try { host = new URL(sbUrl).host; } catch { /* keep as is */ }
      notice = `Connected to ${host}, but table(s) "${process.env.SALES_TABLES || 'sales'}" returned ${q.total} rows (${q.used} usable). Check the table name and that it has data.${d.cols.length ? ' Columns found: ' + d.cols.join(', ') + '.' : ''}`;
    }
    return buildCube(d.rows, 'supabase', q, d.gr, notice);
  }
  const d = demoData(); q.total = q.used = d.rows.length;
  return buildCube(d.rows, 'demo', q, d.gr, 'Showing sample data. Add GOOGLE_API_KEY and SHEET_ID (or the Supabase keys) in Vercel to see your own sales.');
}
