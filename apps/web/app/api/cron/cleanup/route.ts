import { NextResponse, type NextRequest } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { adminClient } from '@/lib/supabase/server';

const ago = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();

// Dipanggil harian oleh GitHub Actions: retensi data (NFR-08) sekaligus menjaga project Supabase tetap aktif.
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET ?? '';
  const got = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  if (!secret || got.length !== secret.length || !timingSafeEqual(Buffer.from(got), Buffer.from(secret))) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const db = adminClient();
  const out: Record<string, number> = {};

  // Screenshot > 14 hari
  const { data: shots } = await db.from('run_cases').select('id, screenshot_path').not('screenshot_path', 'is', null).lt('created_at', ago(14)).limit(1000);
  if (shots?.length) {
    await db.storage.from('screenshots').remove(shots.map((s) => s.screenshot_path!));
    await db.from('run_cases').update({ screenshot_path: null }).in('id', shots.map((s) => s.id));
  }
  out.screenshots = shots?.length ?? 0;

  // Detail run > 90 hari, ringkasan run > 1 tahun
  const { data: old } = await db.from('runs').select('id').lt('started_at', ago(90)).limit(1000);
  const ids = (old ?? []).map((r) => r.id);
  if (ids.length) {
    await db.from('run_cases').delete().in('run_id', ids);
    await db.from('run_metrics').delete().in('run_id', ids);
    await db.from('runs').update({ log: null }).in('id', ids);
  }
  out.run_details = ids.length;
  const del = async (table: string, col: string, days: number, extra?: (q: any) => any) => {
    let q = db.from(table).delete({ count: 'exact' }).lt(col, ago(days));
    if (extra) q = extra(q);
    out[table] = (await q).count ?? 0;
  };
  await del('runs', 'started_at', 365);
  await del('audit_logs', 'at', 90);
  await del('activity_logs', 'at', 90);
  await del('login_attempts', 'at', 30);
  await del('jobs', 'created_at', 30, (q) => q.in('status', ['done', 'failed', 'cancelled']));
  return NextResponse.json({ ok: true, deleted: out });
}
