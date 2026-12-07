// Parser hasil CI (RPT-03). Semua mengembalikan:
// { kind: 'web'|'load', format, status, duration_ms, cases: [{ name, status, duration_ms, error }], summary }

const decode = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const attrs = (s) => Object.fromEntries([...s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], decode(m[2])]));

function overall(cases) {
  if (cases.some((c) => c.status === 'failed')) return 'failed';
  if (cases.some((c) => c.status === 'flaky')) return 'flaky';
  return cases.length ? 'passed' : 'skipped';
}

export function parseJUnit(text) {
  const cases = [];
  for (const m of text.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const a = attrs(m[1]);
    const inner = m[2] ?? '';
    const fail = /<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/.exec(inner);
    const status = fail ? 'failed' : /<skipped\b/.test(inner) ? 'skipped' : 'passed';
    cases.push({
      name: a.classname ? `${a.classname} › ${a.name}` : a.name,
      status,
      duration_ms: Math.round(parseFloat(a.time || '0') * 1000),
      error: fail ? decode(attrs(fail[2]).message || fail[3] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim().slice(0, 2000) : null,
    });
  }
  if (!cases.length && !/<testsuite/.test(text)) throw new Error('Bukan JUnit XML');
  return { kind: 'web', format: 'JUnit XML', status: overall(cases), duration_ms: cases.reduce((a, c) => a + c.duration_ms, 0), cases, summary: { total: cases.length } };
}

export function parsePlaywrightJson(json) {
  const cases = [];
  const map = { expected: 'passed', unexpected: 'failed', flaky: 'flaky', skipped: 'skipped' };
  const walk = (suite, prefix) => {
    const title = [prefix, suite.title].filter(Boolean).join(' › ');
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const results = t.results ?? [];
        const err = results.map((r) => r.error?.message).filter(Boolean).pop();
        cases.push({
          name: [title, spec.title, t.projectName].filter(Boolean).join(' › '),
          status: map[t.status] ?? 'failed',
          duration_ms: results.reduce((a, r) => a + (r.duration || 0), 0),
          error: err ? err.replace(/\u001b\[[0-9;]*m/g, '').slice(0, 2000) : null,
        });
      }
    }
    for (const s of suite.suites ?? []) walk(s, title);
  };
  for (const s of json.suites ?? []) walk(s, '');
  return { kind: 'web', format: 'Playwright JSON', status: overall(cases), duration_ms: Math.round(json.stats?.duration ?? cases.reduce((a, c) => a + c.duration_ms, 0)), cases, summary: { total: cases.length } };
}

// Mendukung --summary-export (threshold: true = dilanggar) dan handleSummary (threshold: { ok }).
export function parseK6Summary(json) {
  const m = json.metrics ?? {};
  const v = (name) => m[name]?.values ?? m[name] ?? {};
  const dur = v('http_req_duration');
  const failed = v('http_req_failed');
  const cases = [];
  for (const [metric, def] of Object.entries(m)) {
    for (const [expr, t] of Object.entries(def.thresholds ?? {})) {
      const ok = typeof t === 'object' ? t.ok : !t;
      cases.push({ name: `${metric}: ${expr}`, status: ok ? 'passed' : 'failed', duration_ms: 0, error: ok ? null : 'Threshold dilanggar' });
    }
  }
  const summary = {
    requests: v('http_reqs').count ?? 0,
    rps: v('http_reqs').rate ?? 0,
    p50: dur.med ?? dur['p(50)'] ?? null,
    p90: dur['p(90)'] ?? null,
    p95: dur['p(95)'] ?? null,
    p99: dur['p(99)'] ?? null,
    avg: dur.avg ?? null,
    error_rate: failed.rate ?? failed.value ?? 0,
    vus_max: v('vus_max').max ?? v('vus_max').value ?? null,
  };
  return { kind: 'load', format: 'k6 summary', status: cases.some((c) => c.status === 'failed') ? 'failed' : 'passed', duration_ms: Math.round(json.state?.testRunDurationMs ?? 0), cases, summary };
}

export function parseReport(text) {
  const t = text.trim();
  if (t.startsWith('<')) return parseJUnit(t);
  let json;
  try { json = JSON.parse(t); } catch { throw new Error('Format laporan tidak dikenali'); }
  if (json.suites && json.config) return parsePlaywrightJson(json);
  if (json.metrics) return parseK6Summary(json);
  throw new Error('JSON bukan Playwright JSON atau k6 summary');
}
