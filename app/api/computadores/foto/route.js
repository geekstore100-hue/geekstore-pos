// Foto de un computador de la tienda (dic 2026), para la cotización y su
// PDF. Se pide desde aquí (mismo dominio del POS) porque el navegador no
// deja leer imágenes de otro dominio para armar el PDF. Solo acepta rutas
// /computadores/foto/... de geekstore.com.co.

export const dynamic = 'force-dynamic';

const TIENDA = (process.env.TIENDA_URL || 'https://www.geekstore.com.co').replace(/\/+$/, '');

export async function GET(request) {
  const ruta = String(new URL(request.url).searchParams.get('ruta') || '');
  if (!/^\/computadores\/foto\/[A-Za-z0-9_-]+\/[^?#]+$/.test(ruta)) {
    return new Response('Ruta no válida', { status: 400 });
  }
  try {
    const res = await fetch(`${TIENDA}${ruta}`, { next: { revalidate: 86400 } });
    if (!res.ok) return new Response('Foto no encontrada', { status: 404 });
    const tipo = res.headers.get('content-type') || 'image/jpeg';
    if (!tipo.startsWith('image/')) return new Response('No es una imagen', { status: 502 });
    return new Response(await res.arrayBuffer(), {
      headers: { 'content-type': tipo, 'cache-control': 'private, max-age=86400' },
    });
  } catch {
    return new Response('No se pudo cargar la foto', { status: 502 });
  }
}
