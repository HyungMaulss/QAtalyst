import { NextResponse } from 'next/server';
import { store, validate } from '../../store';

type Ctx = { params: Promise<{ id: string }> };
const find = async (ctx: Ctx) => { const id = Number((await ctx.params).id); return store.items.findIndex((i) => i.id === id); };
const notFound = () => NextResponse.json({ error: 'Item tidak ditemukan' }, { status: 404 });

export async function GET(_: Request, ctx: Ctx) {
  const i = await find(ctx);
  return i < 0 ? notFound() : NextResponse.json({ data: store.items[i] });
}

export async function PUT(req: Request, ctx: Ctx) {
  const i = await find(ctx);
  if (i < 0) return notFound();
  const body = await req.json().catch(() => null);
  const err = validate(body);
  if (err) return NextResponse.json({ error: err }, { status: 422 });
  store.items[i] = { ...store.items[i], name: body.name.trim(), status: body.status ?? store.items[i].status };
  return NextResponse.json({ data: store.items[i] });
}

export async function DELETE(_: Request, ctx: Ctx) {
  const i = await find(ctx);
  if (i < 0) return notFound();
  store.items.splice(i, 1);
  return new NextResponse(null, { status: 204 });
}
