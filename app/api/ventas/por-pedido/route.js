import { NextResponse } from 'next/server';
import sql from '../../../../lib/db';
import { POST as crearFacturaCompra } from '../../facturas-compra/route';
import { sincronizarProducto } from '../../../../lib/alegraFacturacion';

// POST /api/ventas/por-pedido — "Vender por pedido" (dic 2026).
//
// Un computador del catálogo de la tienda (Compuoriente / Technology Store)
// que NO está en el inventario del POS. En un solo paso, desde Vender:
//   1. Crea el producto en el POS con la referencia del catálogo (o reutiliza
//      el que ya exista con esa referencia). No sale en la tienda como
//      producto suelto (mostrar_en_tienda = false): allá ya está en
//      /computadores.
//   2. Lo crea en Alegra (factura electrónica), como todo producto del POS.
//   3. Registra la factura de compra al proveedor con el COSTO que escribe
//      Nelson (bodega Principal, 1 unidad). Así el equipo entra al inventario,
//      la venta lo saca y la ganancia sale bien en los reportes.
// Después la pantalla de Vender lo pone en la factura de venta.
//
// Body: { ref, nombre, caracteristicas, precio_venta, precio_costo,
//         con_iva, proveedor_id, numero_factura }

export const dynamic = 'force-dynamic';

const hoyBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

export async function POST(request) {
  try {
    const body = await request.json();
    const ref = String(body.ref || '').trim();
    const nombre = String(body.nombre || '').trim();
    const precioVenta = Math.round(Number(body.precio_venta) || 0);
    const costo = Math.round(Number(body.precio_costo) || 0);
    const proveedorId = Number(body.proveedor_id) || 0;
    const numero = String(body.numero_factura || '').trim() || null;

    if (!ref) return NextResponse.json({ ok: false, error: 'Falta la referencia del computador' }, { status: 400 });
    if (!nombre) return NextResponse.json({ ok: false, error: 'Falta el nombre del computador' }, { status: 400 });
    if (!(precioVenta > 0)) return NextResponse.json({ ok: false, error: 'Escribe el precio de venta' }, { status: 400 });
    if (!(costo > 0)) return NextResponse.json({ ok: false, error: 'Escribe el costo (lo que te cobra el proveedor)' }, { status: 400 });
    if (!proveedorId) return NextResponse.json({ ok: false, error: 'Escoge el proveedor' }, { status: 400 });

    const [bodega] = await sql`SELECT id FROM bodegas WHERE nombre = 'Principal' LIMIT 1`;
    if (!bodega) return NextResponse.json({ ok: false, error: 'No se encontró la bodega Principal' }, { status: 500 });

    // 1) Producto: el que ya exista con esa referencia, o uno nuevo.
    let [producto] = await sql`SELECT id, es_inventariable FROM productos WHERE UPPER(referencia) = UPPER(${ref}) LIMIT 1`;
    let creado = false;
    if (producto && producto.es_inventariable === false) {
      return NextResponse.json({ ok: false, error: `La referencia ${ref} ya existe en el POS como servicio (sin inventario). Revísala en Productos.` }, { status: 409 });
    }
    if (!producto) {
      const [cat] = await sql`
        SELECT id FROM categorias
        WHERE nombre ILIKE 'computador%' OR nombre ILIKE 'pc%' OR nombre ILIKE 'portátil%' OR nombre ILIKE 'portatil%'
        ORDER BY (nombre ILIKE 'computador%') DESC, id ASC LIMIT 1
      `.catch(() => []);
      const descripcion = String(body.caracteristicas || '').slice(0, 600) || null;
      [producto] = await sql`
        INSERT INTO productos (referencia, nombre, descripcion, categoria_id, precio_venta, precio_costo,
                               activo, es_inventariable, mostrar_en_tienda, es_gamer)
        VALUES (${ref}, ${nombre.slice(0, 200)}, ${descripcion}, ${cat?.id || null}, ${precioVenta}, ${costo},
                true, true, false, ${/gamer/i.test(nombre)})
        RETURNING id, es_inventariable
      `;
      creado = true;
      const bodegas = await sql`SELECT id FROM bodegas`;
      for (const b of bodegas) {
        await sql`INSERT INTO stock (producto_id, bodega_id, cantidad) VALUES (${producto.id}, ${b.id}, 0)
                  ON CONFLICT (producto_id, bodega_id) DO NOTHING`;
      }
    }

    // 2) Alegra (factura electrónica). Si falla, se avisa pero no se frena la
    //    venta: se puede enviar después desde Productos → Pendientes en Alegra.
    let avisoAlegra = null;
    try {
      await sincronizarProducto(producto.id, { conIva: body.con_iva === true ? true : body.con_iva === false ? false : undefined });
    } catch (e) {
      avisoAlegra = `No se pudo crear en Alegra: ${e.message}`;
    }

    // 3) Factura de compra (misma lógica y validaciones de Facturas de compra).
    const reqCompra = new Request('http://pos.local/api/facturas-compra', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        proveedor_id: proveedorId,
        bodega_id: bodega.id,
        numero,
        fecha_creacion: hoyBogota(),
        notas: `Venta por pedido desde Vender (${ref})${numero ? '' : ' — falta el número de la factura del proveedor'}`,
        retencion_porcentaje: 0,
        retencion_base: 0,
        items: [{ producto_id: producto.id, cantidad: 1, precio: costo, descuento_porcentaje: 0 }],
      }),
    });
    const resCompra = await crearFacturaCompra(reqCompra);
    const compra = await resCompra.json();
    if (!compra.ok) {
      return NextResponse.json({ ok: false, error: `No se pudo registrar la compra: ${compra.error}`, productoId: producto.id }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      productoId: producto.id,
      creado,
      facturaCompraId: compra.facturaId,
      ...(avisoAlegra ? { aviso: avisoAlegra } : {}),
    });
  } catch (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
