import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Lets the browser tell "API asleep on Render" apart from "API never configured".
export async function GET() {
  const base = process.env.SERVER_BASE_URL;
  if (!base) return NextResponse.json({ state: 'not-configured' }, { status: 503 });
  try {
    const res = await fetch(`${base}/health`, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
    return NextResponse.json({ state: res.ok ? 'ok' : 'waking' }, { status: res.ok ? 200 : 503 });
  } catch {
    return NextResponse.json({ state: 'waking' }, { status: 503 });
  }
}
