import { NextResponse } from 'next/server';
import sql from '../../../../lib/db';

// Medios de pago predeterminados de las cotizaciones (dic 2026). Se guardan
// en la tabla "configuracion" (clave medios_pago_cotizacion) y salen solos
// en cada cotización nueva; en cada una se pueden cambiar.
export const dynamic = 'force-dynamic';

const MEDIOS_PAGO_POR_DEFECTO =
  'Tarjeta de crédito o débito, PSE, Nequi o transferencia a Bancolombia. Pago en línea en geekstore.com.co o en nuestra tienda de Kennedy.';

export async function GET() {
  try {
    const [fila] = await sql`SELECT valor FROM configuracion WHERE clave = 'medios_pago_cotizacion'`;
    return NextResponse.json({ ok: true, texto: fila?.valor ?? MEDIOS_PAGO_POR_DEFECTO });
  } catch (error) {
    return NextResponse.json({ ok: true, texto: MEDIOS_PAGO_POR_DEFECTO });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const texto = String(body?.texto ?? '').trim().slice(0, 600);
    await sql`
      INSERT INTO configuracion (clave, valor, actualizado_en)
      VALUES ('medios_pago_cotizacion', ${texto}, NOW())
      ON CONFLICT (clave) DO UPDATE SET valor = ${texto}, actualizado_en = NOW()
    `;
    return NextResponse.json({ ok: true, texto });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
