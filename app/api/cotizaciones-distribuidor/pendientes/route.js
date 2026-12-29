import { NextResponse } from 'next/server';
import sql from '../../../../lib/db';

// Dic 2026: cuántos pedidos de distribuidores están pendientes (el numerito
// de "Distribuidores" en la barra de abajo del celular, components/BarraMovil).
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [f] = await sql`SELECT COUNT(*)::int AS n FROM cotizaciones_distribuidor WHERE estado = 'pendiente'`;
    return NextResponse.json({ ok: true, pendientes: f?.n || 0 });
  } catch {
    return NextResponse.json({ ok: true, pendientes: 0 });
  }
}
