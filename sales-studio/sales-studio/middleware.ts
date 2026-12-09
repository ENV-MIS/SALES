import { NextResponse, type NextRequest } from 'next/server';

/** Optional password. Set DASHBOARD_PASSWORD in Vercel to lock the whole site (any username works). */
export function middleware(req: NextRequest) {
  const pw = process.env.DASHBOARD_PASSWORD;
  if (!pw) return NextResponse.next();
  const h = req.headers.get('authorization') || '';
  if (h.startsWith('Basic ')) {
    try { const [, p] = atob(h.slice(6)).split(/:(.*)/s); if (p === pw) return NextResponse.next(); } catch { /* fall through */ }
  }
  return new NextResponse('Password needed', { status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Sales Studio"' } });
}
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
