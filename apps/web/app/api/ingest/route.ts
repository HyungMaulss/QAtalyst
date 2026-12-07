import { NextResponse, type NextRequest } from 'next/server';
import { parseReport } from '@qatalyst/core';
import { adminClient } from '@/lib/supabase/server';

const MAX_BYTES = 10 * 1024 * 1024;

// RPT-09: pipeline CI mengirim JUnit XML / Playwright JSON / k6 summary dengan ingest token project.
export async function POST(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token || token.length < 32) return NextResponse.json({ error: 'Ingest token tidak ada' }, { status: 401 });
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return NextResponse.json({ error: 'File maks. 10 MB' }, { status: 413 });
  const admin = adminClient();
  const { data: project } = await admin.from('projects').select('id').eq('ingest_token', token).maybeSingle();
  if (!project) return NextResponse.json({ error: 'Ingest token tidak valid' }, { status: 401 });

  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: 'File maks. 10 MB' }, { status: 413 });
  let r;
  try { r = parseReport(text); } catch (e: any) { return NextResponse.json({ error: e.message }, { status: 400 }); }

  const q = req.nextUrl.searchParams;
  const { data: run, error } = await admin.from('runs').insert({
    project_id: project.id, kind: r.kind, source: 'ci', name: (q.get('name') || `CI ${r.format}`).slice(0, 200), status: r.status,
    environment: q.get('env'), tags: (q.get('tags') ?? '').split(',').map((t) => t.trim()).filter(Boolean),
    duration_ms: r.duration_ms, summary: { ...r.summary, format: r.format }, triggered_by: null,
  }).select('id').single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  for (let i = 0; i < r.cases.length; i += 500) {
    const { error: e2 } = await admin.from('run_cases').insert(r.cases.slice(i, i + 500).map((c: any, j: number) => ({ ...c, run_id: run.id, idx: i + j })));
    if (e2) return NextResponse.json({ error: e2.message, run_id: run.id }, { status: 500 });
  }
  return NextResponse.json({ run_id: run.id, status: r.status, format: r.format, cases: r.cases.length }, { status: 201 });
}
