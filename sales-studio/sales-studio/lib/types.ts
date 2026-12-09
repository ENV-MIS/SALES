export type Row = { date: string; party: string; state: string; product: string; brand: string; sub: string; mrp: number; net: number; qty: number; amt: number };
export type Quality = { total: number; used: number; noDate: number; noParty: number; noProduct: number; zeroQty: number; netAboveMrp: number };
export type GrItem = { date: string; party: string; pcs: number; reason: string; group: string; transport: string; dn: string };
export type Dims = { months: string[]; parties: string[]; products: string[]; brands: string[]; subgroups: string[]; states: string[] };
export type Fact = { m: number[]; p: number[]; r: number[]; b: number[]; g: number[]; s: number[]; sq: number[]; sa: number[]; ma: number[]; rq: number[]; ra: number[] };
export type Insight = { id: string; severity: 'high' | 'medium' | 'low' | 'ok'; title: string; summary: string; cols?: [string, string, string?]; items?: { label: string; a: string; b?: string; c?: string }[] };
export type Cube = {
  generatedAt: string; latestTs: number; partialYm: string | null; source: 'supabase' | 'demo'; dims: Dims; fact: Fact;
  quality: Quality; gr: GrItem[]; health: Insight[]; notice?: string;
};
