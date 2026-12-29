import { NextResponse } from 'next/server';

// Ventas de eventos → "Tienda web" (dic 2026): número de la factura
// electrónica de cada pedido y el enlace a su PDF. La factura la hace la
// página (Alegra) al darle "Facturar" en su admin; aquí se le pregunta a la
// página con la clave compartida (DISTRIBUIDOR_CLAVE), la misma con la que
// la página registra las ventas web en el POS.
// POST { referencias: [...] } → { ok, facturas: { ref: { numero, emitida, url } | null } }

export const dynamic = 'force-dynamic';

const TIENDA = (process.env.TIENDA_URL || 'https://www.geekstore.com.co').replace(/\/+$/, '');

export async function POST(request) {
  try {
    const clave = process.env.DISTRIBUIDOR_CLAVE;
    if (!clave) throw new Error('Falta DISTRIBUIDOR_CLAVE en Netlify (POS).');
    const body = await request.json().catch(() => ({}));
    const referencias = (Array.isArray(body?.referencias) ? body.referencias : []).map(String).filter(Boolean).slice(0, 200);
    if (!referencias.length) return NextResponse.json({ ok: true, facturas: {} });
    const res = await fetch(`${TIENDA}/api/publico/facturas-pedidos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-distribuidor-clave': clave },
      body: JSON.stringify({ referencias }),
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || `La página respondió ${res.status}`);
    return NextResponse.json({ ok: true, facturas: data.facturas || {} });
  } catch (error) {
    return NextResponse.json({ ok: false, error: `No se pudieron consultar las facturas: ${error.message}` }, { status: 502 });
  }
}
