// Konfigurasi load test:
// { requests: [{ name, method, url, headers: {k: v}, query: {k: v}, bodyType: 'none'|'json'|'form'|'raw', body,
//                auth: { type: 'none'|'bearer'|'basic'|'apikey', token, username, password, key, value }, extract: { var: 'json.path' } }],
//   stages: [{ duration: detik, target: VU }], thresholds: { p95: ms, errorRate: persen }, sleep: detik }
// Placeholder {{var}} di url/header/body diisi dari hasil extract request sebelumnya (PERF-03).
// {{env.NAMA}} dibaca dari environment saat test jalan (k6: -e NAMA=..., JMeter: -JNAMA=...), jadi token tidak tertulis di skrip.

export const PRESETS = {
  smoke: (vus) => [{ duration: 30, target: Math.min(vus, 2) }],
  load: (vus) => [{ duration: 60, target: vus }, { duration: 180, target: vus }, { duration: 60, target: 0 }],
  stress: (vus) => [{ duration: 60, target: vus }, { duration: 120, target: vus * 2 }, { duration: 120, target: vus * 3 }, { duration: 60, target: 0 }],
  spike: (vus) => [{ duration: 10, target: 1 }, { duration: 10, target: vus * 5 }, { duration: 60, target: vus * 5 }, { duration: 10, target: 0 }],
  soak: (vus) => [{ duration: 120, target: vus }, { duration: 3600, target: vus }, { duration: 120, target: 0 }],
};

export const totalDuration = (stages = []) => stages.reduce((a, s) => a + (Number(s.duration) || 0), 0);
export const maxVus = (stages = []) => stages.reduce((a, s) => Math.max(a, Number(s.target) || 0), 0);

export function emptyRequest() {
  return { name: 'Request 1', method: 'GET', url: 'https://', headers: {}, query: {}, bodyType: 'none', body: '', auth: { type: 'none' }, extract: {} };
}

export function withQuery(url, query = {}) {
  const qs = Object.entries(query).filter(([k]) => k).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return qs ? url + (url.includes('?') ? '&' : '?') + qs : url;
}

function authHeaders(auth = {}) {
  if (auth.type === 'bearer') return { Authorization: `Bearer ${auth.token ?? ''}` };
  if (auth.type === 'basic') return { Authorization: `Basic ${b64(`${auth.username ?? ''}:${auth.password ?? ''}`)}` };
  if (auth.type === 'apikey' && auth.key) return { [auth.key]: auth.value ?? '' };
  return {};
}
const b64 = (s) => (typeof btoa === 'function' ? btoa(unescape(encodeURIComponent(s))) : Buffer.from(s).toString('base64'));

export function requestHeaders(r) {
  const h = { ...authHeaders(r.auth), ...(r.headers ?? {}) };
  const has = (k) => Object.keys(h).some((x) => x.toLowerCase() === k);
  if (r.bodyType === 'json' && !has('content-type')) h['Content-Type'] = 'application/json';
  if (r.bodyType === 'form' && !has('content-type')) h['Content-Type'] = 'application/x-www-form-urlencoded';
  return h;
}

// String JS template literal; {{var}} -> ${vars["var"]}
function tpl(s) {
  const esc = String(s ?? '').replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return '`' + esc.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, v) => (v.startsWith('env.') ? `\${__ENV[${JSON.stringify(v.slice(4))}]}` : `\${vars[${JSON.stringify(v)}]}`)) + '`';
}

function k6Body(r) {
  if (r.bodyType === 'none' || !r.body) return 'null';
  return tpl(r.body);
}

export function k6Script(config) {
  const { requests = [], stages = [], thresholds = {}, sleep = 1 } = config;
  const th = [];
  if (thresholds.p95) th.push(`    http_req_duration: ['p(95)<${Number(thresholds.p95)}'],`);
  if (thresholds.errorRate !== undefined && thresholds.errorRate !== '') th.push(`    http_req_failed: ['rate<${Number(thresholds.errorRate) / 100}'],`);
  const body = requests.map((r, i) => {
    const hdr = Object.entries(requestHeaders(r)).map(([k, v]) => `      ${JSON.stringify(k)}: ${tpl(v)},`).join('\n');
    const ex = Object.entries(r.extract ?? {}).filter(([k, p]) => k && p)
      .map(([k, p]) => `  try { vars[${JSON.stringify(k)}] = res${i}.json(${JSON.stringify(p)}); } catch (e) { /* bukan JSON */ }`).join('\n');
    return `  // ${String(r.name || `Request ${i + 1}`).replace(/\n/g, ' ')}
  const res${i} = http.request(${JSON.stringify(String(r.method || 'GET').toUpperCase())}, ${tpl(withQuery(r.url, r.query))}, ${k6Body(r)}, {
    headers: {
${hdr}
    },
    tags: { name: ${JSON.stringify(r.name || `Request ${i + 1}`)} },
  });
  check(res${i}, { ${JSON.stringify(`${r.name || `Request ${i + 1}`} status 2xx/3xx`)}: (r) => r.status >= 200 && r.status < 400 });${ex ? '\n' + ex : ''}`;
  }).join('\n\n');
  return `// Dibuat oleh QAtalyst
import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
${config.iterations
    ? `  vus: ${Math.max(1, Number(config.vus) || 1)},
  iterations: ${Number(config.iterations)},`
    : `  stages: ${JSON.stringify(stages.map((s) => ({ duration: `${Number(s.duration) || 0}s`, target: Number(s.target) || 0 })))},`}
  thresholds: {
${th.join('\n')}
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

export default function () {
  const vars = {};
${body}

  sleep(${Number(sleep) || 0});
}
`;
}

const xml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jm = (s) => String(s ?? '').replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, v) => (v.startsWith('env.') ? `\${__P(${v.slice(4)})}` : `\${${v}}`));

export function jmeterPlan(config) {
  const { requests = [], stages = [], thresholds = {} } = config;
  // Mode iterasi: tiap thread mengulang sampai total iterasi terpenuhi (dibulatkan ke atas), tanpa batas waktu.
  const it = Number(config.iterations) || 0;
  const threads = Math.max(1, it ? Number(config.vus) || 1 : maxVus(stages));
  const loops = it ? Math.ceil(it / threads) : -1;
  const ramp = Number(stages[0]?.duration) || 1;
  const duration = Math.max(1, totalDuration(stages));
  const samplers = requests.map((r) => {
    let u;
    try { u = new URL(jm(withQuery(r.url, r.query)).replace(/\$\{/g, '%24%7B')); } catch { u = null; }
    const path = u ? decodeURIComponent(u.pathname + u.search) : jm(r.url);
    const headers = Object.entries(requestHeaders(r)).map(([k, v]) => `
            <elementProp name="" elementType="Header">
              <stringProp name="Header.name">${xml(k)}</stringProp>
              <stringProp name="Header.value">${xml(jm(v))}</stringProp>
            </elementProp>`).join('');
    const extractors = Object.entries(r.extract ?? {}).filter(([k, p]) => k && p).map(([k, p]) => `
          <JSONPostProcessor guiclass="JSONPostProcessorGui" testclass="JSONPostProcessor" testname="Ambil ${xml(k)}">
            <stringProp name="JSONPostProcessor.referenceNames">${xml(k)}</stringProp>
            <stringProp name="JSONPostProcessor.jsonPathExprs">$.${xml(p)}</stringProp>
            <stringProp name="JSONPostProcessor.match_numbers">1</stringProp>
          </JSONPostProcessor>
          <hashTree/>`).join('');
    const hasBody = r.bodyType !== 'none' && r.body;
    return `
        <HTTPSamplerProxy guiclass="HttpTestSampleGui" testclass="HTTPSamplerProxy" testname="${xml(r.name)}">
          <stringProp name="HTTPSampler.protocol">${u ? u.protocol.replace(':', '') : 'https'}</stringProp>
          <stringProp name="HTTPSampler.domain">${u ? xml(u.hostname) : ''}</stringProp>
          <stringProp name="HTTPSampler.port">${u?.port ?? ''}</stringProp>
          <stringProp name="HTTPSampler.path">${xml(path)}</stringProp>
          <stringProp name="HTTPSampler.method">${xml(String(r.method || 'GET').toUpperCase())}</stringProp>
          <boolProp name="HTTPSampler.follow_redirects">true</boolProp>
          <boolProp name="HTTPSampler.postBodyRaw">${hasBody ? 'true' : 'false'}</boolProp>
          <elementProp name="HTTPsampler.Arguments" elementType="Arguments">
            <collectionProp name="Arguments.arguments">${hasBody ? `
              <elementProp name="" elementType="HTTPArgument">
                <boolProp name="HTTPArgument.always_encode">false</boolProp>
                <stringProp name="Argument.value">${xml(jm(r.body))}</stringProp>
                <stringProp name="Argument.metadata">=</stringProp>
              </elementProp>` : ''}
            </collectionProp>
          </elementProp>
        </HTTPSamplerProxy>
        <hashTree>
          <HeaderManager guiclass="HeaderPanel" testclass="HeaderManager" testname="Header">
            <collectionProp name="HeaderManager.headers">${headers}
            </collectionProp>
          </HeaderManager>
          <hashTree/>${thresholds.p95 ? `
          <DurationAssertion guiclass="DurationAssertionGui" testclass="DurationAssertion" testname="Durasi maks">
            <stringProp name="DurationAssertion.duration">${Number(thresholds.p95)}</stringProp>
          </DurationAssertion>
          <hashTree/>` : ''}${extractors}
        </hashTree>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Dibuat oleh QAtalyst. JMeter tidak punya threshold p95 bawaan; DurationAssertion dipakai per request. -->
<jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3">
  <hashTree>
    <TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="QAtalyst Load Test"/>
    <hashTree>
      <ThreadGroup guiclass="ThreadGroupGui" testclass="ThreadGroup" testname="Pengguna">
        <stringProp name="ThreadGroup.num_threads">${threads}</stringProp>
        <stringProp name="ThreadGroup.ramp_time">${ramp}</stringProp>
        <boolProp name="ThreadGroup.scheduler">${it ? 'false' : 'true'}</boolProp>
        <stringProp name="ThreadGroup.duration">${it ? '' : duration}</stringProp>
        <elementProp name="ThreadGroup.main_controller" elementType="LoopController" guiclass="LoopControlPanel" testclass="LoopController">
          <intProp name="LoopController.loops">${loops}</intProp>
          <boolProp name="LoopController.continue_forever">false</boolProp>
        </elementProp>
      </ThreadGroup>
      <hashTree>${samplers}
      </hashTree>
    </hashTree>
  </hashTree>
</jmeterTestPlan>
`;
}
