import { createHmac, timingSafeEqual } from 'node:crypto';

// Token akses proxy: "<userId>.<exp>.<sig>". Hanya dicek dengan HMAC, tanpa database, supaya tiap aset tetap cepat.
const TTL = 8 * 3600;

function secret() {
  if (process.env.PROXY_SECRET) return process.env.PROXY_SECRET;
  const k = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return k ? createHmac('sha256', k).update('qatalyst-proxy').digest('hex') : null;
}
const sig = (key: string, body: string) => createHmac('sha256', key).update(body).digest('base64url');

export function proxyOrigin() {
  try { return process.env.PROXY_ORIGIN ? new URL(process.env.PROXY_ORIGIN) : null; } catch { return null; }
}
export const proxyReady = () => !!(proxyOrigin() && secret());

export function signToken(uid: string) {
  const key = secret()!;
  const body = `${uid}.${Math.floor(Date.now() / 1000) + TTL}`;
  return `${body}.${sig(key, body)}`;
}

export function verifyToken(t: string | null | undefined) {
  const key = secret();
  if (!key || !t) return false;
  const i = t.lastIndexOf('.');
  if (i < 0) return false;
  const body = t.slice(0, i), a = Buffer.from(t.slice(i + 1)), b = Buffer.from(sig(key, body));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  return Number(body.split('.')[1]) > Date.now() / 1000;
}
