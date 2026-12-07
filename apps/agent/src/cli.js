#!/usr/bin/env node
import { createClient } from '@supabase/supabase-js';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { record } from './recorder.js';
import { replay } from './replay.js';
import { runLoad } from './load.js';

const VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const DIR = join(homedir(), '.qatalyst');
const SESSION = join(DIR, 'session.json');
const CONFIG = join(DIR, 'config.json');
if (existsSync('.env')) process.loadEnvFile('.env'); // nilai rahasia (PASSWORD, dll.) untuk replay

const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return {}; } };
const writeJson = (f, d) => { mkdirSync(DIR, { recursive: true }); writeFileSync(f, JSON.stringify(d), { mode: 0o600 }); };
const storage = {
  getItem: (k) => readJson(SESSION)[k] ?? null,
  setItem: (k, v) => writeJson(SESSION, { ...readJson(SESSION), [k]: v }),
  removeItem: (k) => { const d = readJson(SESSION); delete d[k]; writeJson(SESSION, d); },
};

function makeClient(cfg) {
  if (!cfg.url || !cfg.key) {
    console.error('Supabase belum diatur. Jalankan: qatalyst-agent login --url https://<project>.supabase.co --key <anon key>');
    process.exit(1);
  }
  return createClient(cfg.url, cfg.key, { auth: { storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
}

function ask(question, hidden = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
  return new Promise((res) => rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); res(a.trim()); }));
}

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };

async function login() {
  const cfg = { ...readJson(CONFIG) };
  cfg.url = arg('--url') ?? process.env.QATALYST_SUPABASE_URL ?? cfg.url;
  cfg.key = arg('--key') ?? process.env.QATALYST_SUPABASE_ANON_KEY ?? cfg.key;
  writeJson(CONFIG, cfg);
  const sb = makeClient(cfg);
  const email = await ask('Email: ');
  const password = await ask('Password: ', true);
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) { console.error('Login gagal:', error.message); process.exit(1); }
  const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
    const { data: f } = await sb.auth.mfa.listFactors();
    const code = await ask('Kode MFA (aplikasi authenticator): ');
    const { error: e } = await sb.auth.mfa.challengeAndVerify({ factorId: f.totp[0].id, code });
    if (e) { console.error('Kode MFA salah:', e.message); process.exit(1); }
  }
  console.log(`Masuk sebagai ${email}. Jalankan "qatalyst-agent" untuk mulai menerima job.`);
  process.exit(0);
}

async function start() {
  const sb = makeClient(readJson(CONFIG));
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { console.error('Belum login. Jalankan: qatalyst-agent login'); process.exit(1); }
  const uid = session.user.id;
  console.log(`QAtalyst Agent v${VERSION} · ${session.user.email} · menunggu job...`);

  const presence = sb.channel('agents', { config: { presence: { key: uid } } });
  presence.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') await presence.track({ version: VERSION, host: hostname(), since: new Date().toISOString() });
  });

  const queue = new Set();
  let busy = false;
  const pump = async () => {
    if (busy) return;
    busy = true;
    try {
      while (queue.size) {
        const id = queue.values().next().value;
        queue.delete(id);
        await handle(sb, id);
      }
    } finally { busy = false; }
  };
  const poll = async () => {
    const { data } = await sb.from('jobs').select('id').eq('user_id', uid).eq('status', 'queued').order('created_at');
    for (const j of data ?? []) queue.add(j.id);
    pump();
  };
  sb.channel('jobs').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'jobs', filter: `user_id=eq.${uid}` }, (p) => { queue.add(p.new.id); pump(); }).subscribe();
  await poll();
  setInterval(poll, 15_000); // cadangan bila Realtime terputus
}

async function handle(sb, id) {
  const { data: claimed } = await sb.from('jobs').update({ status: 'running', started_at: new Date().toISOString() }).eq('id', id).eq('status', 'queued').select();
  const job = claimed?.[0];
  if (!job) return;
  console.log(`> job ${job.type} ${job.id}`);
  const shouldStop = async () => {
    const { data } = await sb.from('jobs').select('status').eq('id', job.id).single();
    return ['stopping', 'cancelled'].includes(data?.status);
  };
  const finish = (status, error) => sb.from('jobs').update({ status, error: error ?? null, finished_at: new Date().toISOString() }).eq('id', job.id);
  let run = null;
  try {
    const p = job.payload;
    if (job.type === 'record') {
      const { data: last } = await sb.from('steps').select('idx').eq('recording_id', p.recording_id).order('idx', { ascending: false }).limit(1);
      let idx = Math.floor(last?.[0]?.idx ?? 0);
      await record({
        url: p.start_url,
        shouldStop,
        onStep: async (s) => {
          const { error } = await sb.from('steps').insert({ recording_id: p.recording_id, idx: ++idx, type: s.type, locators: s.locators, value: s.value == null ? null : String(s.value), meta: s.meta });
          if (error) throw error;
          console.log(`  + ${s.type}${s.value ? ' ' + s.value : ''}`);
        },
      });
      await finish('done');
    } else if (job.type === 'replay') {
      const [{ data: rec }, { data: steps }] = await Promise.all([
        sb.from('recordings').select('id, name, project_id').eq('id', p.recording_id).single(),
        sb.from('steps').select('*').eq('recording_id', p.recording_id).order('idx'),
      ]);
      run = await createRun(sb, job, { project_id: rec.project_id, kind: 'web', name: rec.name, recording_id: rec.id, environment: p.environment ?? null });
      const t0 = Date.now();
      const log = [];
      const status = await replay({
        steps,
        headless: p.headless ?? false,
        onCase: async (c) => {
          let screenshot_path = null;
          if (c.screenshot) {
            screenshot_path = `${run.id}/${c.idx}.jpg`;
            const { error } = await sb.storage.from('screenshots').upload(screenshot_path, c.screenshot, { contentType: 'image/jpeg' });
            if (error) screenshot_path = null;
          }
          log.push(`[${c.status}] ${c.name}${c.error ? ' — ' + c.error : ''}`);
          await sb.from('run_cases').insert({ run_id: run.id, idx: c.idx, name: c.name, status: c.status, duration_ms: c.duration_ms, error: c.error ?? null, screenshot_path });
        },
      });
      await sb.from('runs').update({ status, duration_ms: Date.now() - t0, log: log.slice(-200).join('\n') }).eq('id', run.id);
      await finish('done');
    } else if (job.type === 'load') {
      run = await createRun(sb, job, { project_id: p.project_id, kind: 'load', name: p.name, load_test_id: p.load_test_id, environment: p.environment ?? null });
      const res = await runLoad({ config: p.config, shouldStop, onMetric: (m) => sb.from('run_metrics').insert({ run_id: run.id, ...m }) });
      await sb.from('runs').update({ status: res.status, duration_ms: res.duration_ms, summary: res.summary, log: res.log }).eq('id', run.id);
      await finish(res.status === 'cancelled' ? 'cancelled' : 'done');
    }
    console.log(`< selesai ${job.type}`);
  } catch (e) {
    console.error(`< gagal: ${e.message}`);
    if (run) await sb.from('runs').update({ status: 'failed', log: e.message }).eq('id', run.id);
    await finish('failed', e.message);
  }
}

async function createRun(sb, job, fields) {
  const { data, error } = await sb.from('runs').insert({ ...fields, source: 'agent', status: 'running' }).select().single();
  if (error) throw error;
  await sb.from('jobs').update({ run_id: data.id }).eq('id', job.id);
  return data;
}

const cmd = process.argv[2];
if (cmd === 'login') login();
else if (cmd === 'logout') { writeJson(SESSION, {}); console.log('Keluar.'); }
else if (cmd === '--version' || cmd === '-v') console.log(VERSION);
else if (!cmd || cmd === 'start') start();
else console.log('Pemakaian: qatalyst-agent [start | login --url URL --key ANON_KEY | logout | --version]');
