import { NextResponse } from 'next/server';

// Computadores de la tienda (Compuoriente y Technology Store) para el
// buscador "Computadores (catálogo)" de las cotizaciones (dic 2026).
// Los lee de geekstore.com.co/api/computadores/catalogo: el mismo precio
// final, nombre, especificaciones y foto que ve el cliente en la página.

export const dynamic = 'force-dynamic';

const TIENDA = (process.env.TIENDA_URL || 'https://www.geekstore.com.co').replace(/\/+$/, '');

export async function GET() {
  try {
    const res = await fetch(`${TIENDA}/api/computadores/catalogo`, { next: { revalidate: 600 } });
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || `La tienda respondió ${res.status}`);
    return NextResponse.json({ ok: true, equipos: data.equipos || [] });
  } catch (error) {
    return NextResponse.json({ ok: false, error: `No se pudo leer el catálogo de computadores: ${error.message}` }, { status: 502 });
  }
}
