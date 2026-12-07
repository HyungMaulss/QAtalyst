import { NextResponse } from 'next/server';
import { store, validate, MAX_ITEMS } from '../store';

export async function GET() {
  return NextResponse.json({ data: store.items, total: store.items.length });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const err = validate(body);
  if (err) return NextResponse.json({ error: err }, { status: 422 });
  if (store.items.length >= MAX_ITEMS) store.items.shift();
  const item = { id: store.next++, name: body.name.trim(), status: body.status ?? 'lulus', created_at: new Date().toISOString() };
  store.items.push(item);
  return NextResponse.json({ data: item, token: `demo-${item.id}` }, { status: 201 });
}
