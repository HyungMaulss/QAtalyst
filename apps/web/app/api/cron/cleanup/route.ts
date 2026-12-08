import { NextResponse, type NextRequest } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { adminClient } from '@/lib/supabase/server';

const ago = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();

// Dipanggil harian oleh GitHub Actions: retensi log sekaligus menjaga project Supabase Free tetap aktif.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET ?? '';
  const got = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = adminClient();
  const out: Record<string, number> = {};
  for (const [table, days] of [['audit_logs', 90], ['activity_logs', 90], ['login_attempts', 30]] as const) {
    const { count, error } = await db.from(table).delete({ count: 'exact' }).lt('at', ago(days));
    if (error) return NextResponse.json({ error: `${table}: ${error.message}` }, { status: 500 });
    out[table] = count ?? 0;
  }
  return NextResponse.json({ ok: true, deleted: out });
}
