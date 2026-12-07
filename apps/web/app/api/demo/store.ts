// REST API demo Playground (SBX-09). Data di memori per instance server: sengaja sederhana, reset saat redeploy.
export type Item = { id: number; name: string; status: string; created_at: string };
const g = globalThis as unknown as { __demo?: { items: Item[]; next: number } };
export const store = (g.__demo ??= {
  items: [{ id: 1, name: 'Login', status: 'lulus', created_at: new Date().toISOString() }, { id: 2, name: 'Checkout', status: 'gagal', created_at: new Date().toISOString() }],
  next: 3,
});
export const MAX_ITEMS = 500;

export function validate(body: any): string | null {
  if (!body || typeof body.name !== 'string' || !body.name.trim()) return 'name wajib diisi';
  if (body.name.length > 100) return 'name maks. 100 karakter';
  if (body.status !== undefined && !['lulus', 'gagal', 'flaky', 'dilewati'].includes(body.status)) return 'status harus lulus, gagal, flaky, atau dilewati';
  return null;
}
