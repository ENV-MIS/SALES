import { NextResponse } from 'next/server';
import { getCube } from '@/lib/source';
import type { Cube } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
let cache: { t: number; v: Cube } | null = null;

export async function GET(req: Request) {
  const force = new URL(req.url).searchParams.get('force') === '1';
  try {
    if (!force && cache && Date.now() - cache.t < 5 * 60 * 1000) return NextResponse.json(cache.v);
    const v = await getCube();
    cache = { t: Date.now(), v };
    return NextResponse.json(v);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
