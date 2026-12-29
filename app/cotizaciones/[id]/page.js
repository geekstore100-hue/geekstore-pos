'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import Shell from '../../../components/Shell';
import { generarPdfCotizacion, numeroCotizacion, pesos } from '../../../lib/cotizacionPdf';
import { marcarOpciones, limpiarOpcionesSueltas } from '../../../lib/opcionesCotizacion';

// Cotizaciones → nueva / editar (octubre 2026).
// Se buscan productos del POS, se ajustan cantidades, precios y descuentos,
// y se descarga el PDF con el diseño "Poder" (lib/cotizacionPdf.js).

const NOTAS_POR_DEFECTO = 'Precios sujetos a disponibilidad de inventario. Garantía según el producto.';
const NOTA_TOTAL_POR_DEFECTO = 'Valores en pesos colombianos (COP), IVA incluido.';

// El texto debajo del total que se usó la última vez queda como sugerido
// para la siguiente cotización nueva (solo en este navegador).
function notaTotalGuardada() {
  try {
    const v = localStorage.getItem('cotizacionNotaTotal');
    return v === null ? NOTA_TOTAL_POR_DEFECTO : v;
  } catch {
    return NOTA_TOTAL_POR_DEFECTO;
  }
}

function normalizar(t) {
  return String(t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[-_/.,;:()]+/g, ' ')
    .replace(/(\d+)\s*(?:en|in|x)\s*(\d+)/g, '$1en$2')
    .replace(/\b(?:play\s*station|playstation|play|ps)\s*([1-5])\b/g, 'ps$1 playstation $1')
    .replace(/\s+/g, ' ')
    .trim();
}

function lineaDesdeProducto(p) {
  return {
    clave: `${p.id}-${Math.random().toString(36).slice(2, 7)}`,
    producto_id: p.id,
    referencia: p.referencia,
    nombre: p.nombre,
    imagen_key: p.imagen_key,
    cantidad: 1,
    precio_unitario: Math.round(Number(p.precio_venta) || 0),
    descuento_pct: 0,
    stock: Number(p.stock) || 0,
    inventariable: p.es_inventariable !== false,
    grupo: '',
  };
}

// Dic 2026: línea de un computador del catálogo de la tienda (Compuoriente
// y Technology Store). Guarda la foto, la ficha y las características para
// el PDF; las mejoras de RAM/disco se escogen al agregarlo.
function lineaDesdePc(e) {
  return {
    clave: `pc-${e.ref}-${Math.random().toString(36).slice(2, 7)}`,
    producto_id: null,
    referencia: e.ref,
    nombre: e.nombre,
    imagen_key: null,
    cantidad: 1,
    precio_unitario: Math.round(Number(e.precio) || 0),
    descuento_pct: 0,
    grupo: '',
    pc: { foto: e.foto || null, url: e.url || null, caracteristicas: e.caracteristicas || '' },
    // Solo mientras se arma la cotización (no se guarda):
    pcBase: { nombre: e.nombre, precio: Math.round(Number(e.precio) || 0), mejoras: e.mejoras || { ram: [], ssd: [] }, ram: '', ssd: '' },
  };
}

const fotoPc = (ruta) => (ruta ? `/api/computadores/foto?ruta=${encodeURIComponent(ruta)}` : null);

function totalLinea(l) {
  const bruto = (Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0);
  return Math.round(bruto * (1 - Math.min(100, Math.max(0, Number(l.descuento_pct) || 0)) / 100));
}

export default function EditarCotizacionPage() {
  const { id } = useParams();
  const router = useRouter();
  const esNueva = id === 'nueva';

  const [productos, setProductos] = useState([]);
  const [vendedores, setVendedores] = useState([]);
  const [empresa, setEmpresa] = useState({});
  const [busqueda, setBusqueda] = useState('');
  const [lineas, setLineas] = useState([]);
  const [cliente, setCliente] = useState({ cliente_nombre: '', cliente_documento: '', cliente_telefono: '', cliente_email: '' });
  const [vendedor, setVendedor] = useState('');
  const [validez, setValidez] = useState(8);
  const [notas, setNotas] = useState(NOTAS_POR_DEFECTO);
  const [notaTotal, setNotaTotal] = useState(NOTA_TOTAL_POR_DEFECTO);
  const [guardada, setGuardada] = useState(null); // la cotización tal como quedó en la base
  const [cambios, setCambios] = useState(false);
  const [cargando, setCargando] = useState(!esNueva);
  const [trabajando, setTrabajando] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const buscadorRef = useRef(null);
  // Dic 2026: computadores del catálogo de la tienda y medios de pago.
  const [pcs, setPcs] = useState(null); // null = sin cargar
  const [errorPcs, setErrorPcs] = useState('');
  const [busquedaPc, setBusquedaPc] = useState('');
  const [mediosPago, setMediosPago] = useState('');
  const [mensajeMedios, setMensajeMedios] = useState('');

  useEffect(() => {
    if (esNueva) setNotaTotal(notaTotalGuardada());
    fetch('/api/productos?para=venta')
      .then((r) => r.json())
      .then((d) => d.ok && setProductos(d.productos || []))
      .catch(() => {});
    fetch('/api/vendedores')
      .then((r) => r.json())
      .then((d) => d.ok && setVendedores((d.vendedores || []).filter((v) => v.activo !== false)))
      .catch(() => {});
    fetch('/api/configuracion/datos-empresa')
      .then((r) => r.json())
      .then((d) => d.ok && setEmpresa(d))
      .catch(() => {});
    if (esNueva) {
      fetch('/api/configuracion/medios-pago')
        .then((r) => r.json())
        .then((d) => d.ok && setMediosPago(d.texto || ''))
        .catch(() => {});
    }
  }, []);

  function cargarPcs() {
    if (pcs !== null) return;
    setPcs([]);
    setErrorPcs('');
    fetch('/api/computadores')
      .then((r) => r.json())
      .then((d) => {
        if (!d.ok) throw new Error(d.error || 'No se pudo cargar');
        setPcs(d.equipos || []);
      })
      .catch((e) => {
        setErrorPcs(e.message);
        setPcs(null);
      });
  }

  const resultadosPc = useMemo(() => {
    const q = normalizar(busquedaPc);
    if (q.length < 2 || !pcs) return [];
    const palabras = q.split(' ').filter(Boolean);
    return pcs
      .filter((e) => {
        const t = normalizar(`${e.nombre} ${e.ref} ${e.tipo} ${e.caracteristicas}`);
        return palabras.every((w) => t.includes(w));
      })
      .slice(0, 12);
  }, [busquedaPc, pcs]);

  function agregarPc(e) {
    setLineas((ls) => [...ls, lineaDesdePc(e)]);
    setBusquedaPc('');
    marcar();
  }

  // Mejora de RAM o disco de un computador: cambia el precio y el nombre.
  function cambiarMejoraPc(clave, tipo, key) {
    setLineas((ls) =>
      ls.map((l) => {
        if (l.clave !== clave || !l.pcBase) return l;
        const b = { ...l.pcBase, [tipo]: key };
        const ram = b.mejoras.ram.find((o) => o.key === b.ram);
        const ssd = b.mejoras.ssd.find((o) => o.key === b.ssd);
        const extras = [ram ? `RAM ${ram.label}` : null, ssd ? `disco ${ssd.label}` : null].filter(Boolean);
        return {
          ...l,
          pcBase: b,
          precio_unitario: b.precio + (ram?.precio || 0) + (ssd?.precio || 0),
          nombre: extras.length ? `${b.nombre} (con mejora: ${extras.join(' y ')})` : b.nombre,
        };
      })
    );
    marcar();
  }

  async function guardarMediosPredeterminados() {
    setMensajeMedios('');
    try {
      const r = await fetch('/api/configuracion/medios-pago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto: mediosPago }),
      }).then((x) => x.json());
      setMensajeMedios(r.ok ? '✓ Guardado: saldrá en las cotizaciones nuevas.' : r.error || 'No se pudo guardar');
    } catch {
      setMensajeMedios('No se pudo guardar');
    }
  }

  useEffect(() => {
    if (esNueva) return;
    setCargando(true);
    fetch(`/api/cotizaciones/${id}`)
      .then((r) => r.json())
      .then((d) => {
        if (!d.ok) throw new Error(d.error || 'No se pudo cargar');
        cargarEnFormulario(d.cotizacion);
      })
      .catch((e) => setError(e.message))
      .finally(() => setCargando(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  function cargarEnFormulario(c) {
    setGuardada(c);
    setCliente({
      cliente_nombre: c.cliente_nombre || '',
      cliente_documento: c.cliente_documento || '',
      cliente_telefono: c.cliente_telefono || '',
      cliente_email: c.cliente_email || '',
    });
    setVendedor(c.vendedor || '');
    setValidez(c.validez_dias || 8);
    setNotas(c.notas || '');
    setNotaTotal(c.nota_total == null ? NOTA_TOTAL_POR_DEFECTO : c.nota_total);
    setMediosPago(c.medios_pago || '');
    setLineas((c.items || []).map((it, i) => ({ ...it, clave: `g${i}-${it.producto_id || 'libre'}` })));
    setCambios(false);
  }

  // Stock actual de cada producto (para avisar si no alcanza).
  const stockPorId = useMemo(() => new Map(productos.map((p) => [Number(p.id), p])), [productos]);

  const resultados = useMemo(() => {
    const q = normalizar(busqueda);
    if (q.length < 2) return [];
    const palabras = q.split(' ').filter(Boolean);
    const frase = q;
    const puntuados = [];
    for (const p of productos) {
      const texto = normalizar(`${p.nombre} ${p.referencia}`);
      if (!palabras.every((w) => texto.includes(w))) continue;
      let puntos = texto.includes(frase) ? 10 : 0;
      if (String(p.referencia) === busqueda.trim()) puntos += 50;
      if (Number(p.stock) > 0 || p.es_inventariable === false) puntos += 2;
      puntuados.push({ p, puntos });
    }
    return puntuados.sort((a, b) => b.puntos - a.puntos).slice(0, 12).map((x) => x.p);
  }, [busqueda, productos]);

  function marcar() {
    setCambios(true);
    setMensaje('');
  }

  function agregar(p) {
    setLineas((ls) => {
      const existente = ls.find((l) => l.producto_id === p.id && Number(l.descuento_pct) === 0);
      if (existente) return ls.map((l) => (l === existente ? { ...l, cantidad: Number(l.cantidad) + 1 } : l));
      return [...ls, lineaDesdeProducto(p)];
    });
    setBusqueda('');
    marcar();
    buscadorRef.current?.focus();
  }

  function agregarLibre() {
    setLineas((ls) => [
      ...ls,
      { clave: `libre-${Date.now()}`, producto_id: null, referencia: '', nombre: '', imagen_key: null, cantidad: 1, precio_unitario: 0, descuento_pct: 0 },
    ]);
    marcar();
  }

  function cambiarLinea(clave, cambio) {
    setLineas((ls) => ls.map((l) => (l.clave === clave ? { ...l, ...cambio } : l)));
    marcar();
  }

  function quitarLinea(clave) {
    setLineas((ls) => ls.filter((l) => l.clave !== clave));
    marcar();
  }

  function mover(clave, dir) {
    setLineas((ls) => {
      const i = ls.findIndex((l) => l.clave === clave);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= ls.length) return ls;
      const copia = [...ls];
      [copia[i], copia[j]] = [copia[j], copia[i]];
      return copia;
    });
    marcar();
  }

  // Opciones (nov 2026): las líneas con el mismo "grupo" son opciones para
  // lo mismo que pidió el cliente; solo la opción A suma al total.
  const marcadas = useMemo(() => limpiarOpcionesSueltas(marcarOpciones(lineas)), [lineas]);
  const infoPorClave = useMemo(() => new Map(marcadas.map((l) => [l.clave, l])), [marcadas]);
  const queSuman = marcadas.filter((l) => !l.alternativa);
  const subtotal = queSuman.reduce((a, l) => a + (Number(l.cantidad) || 0) * (Number(l.precio_unitario) || 0), 0);
  const total = queSuman.reduce((a, l) => a + totalLinea(l), 0);
  const hayOpciones = marcadas.some((l) => l.alternativa);

  async function guardar() {
    setError('');
    setMensaje('');
    if (!lineas.length) {
      setError('Agrega al menos un producto.');
      return null;
    }
    if (lineas.some((l) => !String(l.nombre || '').trim())) {
      setError('Hay una línea sin nombre.');
      return null;
    }
    setTrabajando('guardar');
    try {
      const cuerpo = {
        ...cliente,
        vendedor,
        validez_dias: Number(validez) || 8,
        notas,
        nota_total: notaTotal,
        medios_pago: mediosPago,
        items: lineas.map(({ producto_id, referencia, nombre, cantidad, precio_unitario, descuento_pct, grupo, pc }) => ({
          producto_id,
          referencia,
          nombre,
          cantidad: Number(cantidad),
          precio_unitario: Number(precio_unitario),
          descuento_pct: Number(descuento_pct) || 0,
          grupo: grupo || '',
          ...(pc ? { pc } : {}),
        })),
      };
      const res = await fetch(esNueva || !guardada ? '/api/cotizaciones' : `/api/cotizaciones/${guardada.id}`, {
        method: esNueva || !guardada ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'No se pudo guardar');
      cargarEnFormulario(data.cotizacion);
      setMensaje(`✅ Cotización ${numeroCotizacion(data.cotizacion.id)} guardada.`);
      if (esNueva) router.replace(`/cotizaciones/${data.cotizacion.id}`);
      return data.cotizacion;
    } catch (e) {
      setError(e.message);
      return null;
    } finally {
      setTrabajando('');
    }
  }

  // Guarda si hay cambios y devuelve la cotización lista para el PDF.
  async function cotizacionAlDia() {
    if (guardada && !cambios) return guardada;
    return guardar();
  }

  async function pdf(accion) {
    const c = await cotizacionAlDia();
    if (!c) return;
    setTrabajando(accion);
    setError('');
    try {
      const doc = await generarPdfCotizacion(c, empresa);
      const nombreArchivo = `Cotizacion-${numeroCotizacion(c.id)}-GeekStore.pdf`;
      if (accion === 'compartir') {
        const archivo = new File([doc.output('blob')], nombreArchivo, { type: 'application/pdf' });
        if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
          await navigator.share({ files: [archivo], title: `Cotización ${numeroCotizacion(c.id)}` }).catch(() => {});
          return;
        }
        doc.save(nombreArchivo);
        setMensaje('Este navegador no permite compartir archivos: se descargó el PDF para que lo adjuntes.');
        return;
      }
      if (accion === 'ver') {
        window.open(doc.output('bloburl'), '_blank');
        return;
      }
      doc.save(nombreArchivo);
    } catch (e) {
      setError(`No se pudo crear el PDF: ${e.message}`);
    } finally {
      setTrabajando('');
    }
  }

  function enlaceWhatsapp() {
    const tel = String(cliente.cliente_telefono || '').replace(/\D/g, '');
    if (!tel || !guardada) return null;
    const numero = tel.length === 10 ? `57${tel}` : tel;
    const nombre = cliente.cliente_nombre ? ` ${cliente.cliente_nombre.split(' ')[0]}` : '';
    const texto = `Hola${nombre}, te comparto la cotización ${numeroCotizacion(guardada.id)} de Geek Store por ${pesos(guardada.total)}. ¡Quedo atento!`;
    return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
  }

  const wa = enlaceWhatsapp();

  return (
    <Shell title={esNueva ? 'Nueva cotización' : guardada ? `Cotización ${numeroCotizacion(guardada.id)}` : 'Cotización'}>
      {/* Dic 2026: en celular, total + Guardar + PDF fijos abajo (encima de la
          barra de accesos), para no tener que bajar hasta el final. */}
      <style>{`
        .cot-barra-movil { display: none; }
        @media (max-width: 768px) {
          .cot-barra-movil {
            display: flex; align-items: center; gap: 8px; position: fixed; left: 8px; right: 8px; z-index: 44;
            bottom: calc(70px + env(safe-area-inset-bottom)); padding: 8px 10px; border-radius: 14px;
            background: #0b0f1a; color: #fff; box-shadow: 0 10px 30px rgba(0,0,0,.25);
          }
          .cot-barra-movil .t { flex: 1; min-width: 0; }
          .cot-barra-movil .t small { display: block; font-size: 11px; color: #a3aec2; }
          .cot-barra-movil .t strong { font-size: 17px; color: #19c3ff; }
          .cot-barra-movil button { border: 0; border-radius: 10px; padding: 10px 12px; font-weight: 700; font-size: 13px; cursor: pointer; }
          .pos-main { padding-bottom: 170px !important; }
          .pos-boton-panico { bottom: calc(140px + env(safe-area-inset-bottom)) !important; }
        }
      `}</style>
      {!cargando ? (
        <div className="cot-barra-movil">
          <div className="t">
            <small>{lineas.length} producto{lineas.length === 1 ? '' : 's'}{cambios ? ' · sin guardar' : ''}</small>
            <strong>{pesos(total)}</strong>
          </div>
          <button type="button" onClick={guardar} disabled={!!trabajando || (!cambios && !!guardada)} style={{ background: '#1f2937', color: '#fff' }}>
            {trabajando === 'guardar' ? '…' : guardada && !cambios ? '✓ Guardada' : 'Guardar'}
          </button>
          <button type="button" onClick={() => pdf('compartir')} disabled={!!trabajando || !lineas.length} style={{ background: '#19c3ff', color: '#04121c' }}>
            {trabajando === 'compartir' ? '…' : '📄 PDF'}
          </button>
        </div>
      ) : null}
      <div style={{ marginBottom: '14px', display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
        <Link href="/cotizaciones" style={{ color: 'var(--teal-dark)', fontSize: '14px' }}>← Todas las cotizaciones</Link>
        {cambios && <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Hay cambios sin guardar</span>}
      </div>

      {cargando ? (
        <div style={s.card}>Cargando…</div>
      ) : (
        <div className="cot-rejilla" style={s.rejilla}>
          <div style={{ minWidth: 0 }}>
            <div style={s.card}>
              <h3 style={s.titulo}>Productos</h3>
              <div style={{ position: 'relative' }}>
                <input
                  ref={buscadorRef}
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && resultados[0]) {
                      e.preventDefault();
                      agregar(resultados[0]);
                    }
                  }}
                  placeholder="Buscar producto por nombre o referencia…"
                  style={s.input}
                  autoFocus={esNueva}
                />
                {resultados.length > 0 && (
                  <div style={s.resultados}>
                    {resultados.map((p) => (
                      <button key={p.id} type="button" onClick={() => agregar(p)} style={s.resultado}>
                        {p.imagen_key ? <img src={`/api/imagenes/${p.imagen_key}`} alt="" style={s.mini} /> : <span style={s.mini} />}
                        <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                          <span style={{ display: 'block', fontSize: '14px', fontWeight: 600 }}>{p.nombre}</span>
                          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                            Ref. {p.referencia} · {p.es_inventariable === false ? 'Servicio' : `Stock ${Number(p.stock) || 0}`}
                          </span>
                        </span>
                        <strong style={{ fontSize: '14px' }}>{pesos(p.precio_venta)}</strong>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" onClick={agregarLibre} style={{ ...s.btnLink, marginTop: '8px' }}>
                + Agregar línea libre (servicio, envío, algo que no está en el POS)
              </button>

              {/* Dic 2026: computadores de Compuoriente y Technology Store (los de geekstore.com.co/computadores). */}
              <div style={{ position: 'relative', marginTop: '14px' }}>
                <label style={s.etiqueta}>
                  🖥️ Computadores (catálogo de la página: Compuoriente y Technology Store)
                  <input
                    value={busquedaPc}
                    onFocus={cargarPcs}
                    onChange={(e) => {
                      cargarPcs();
                      setBusquedaPc(e.target.value);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && resultadosPc[0]) {
                        e.preventDefault();
                        agregarPc(resultadosPc[0]);
                      }
                    }}
                    placeholder="Buscar computador: referencia, modelo, procesador, “rtx 5060”…"
                    style={s.input}
                  />
                </label>
                {errorPcs ? <div style={{ fontSize: '12px', color: '#c0392b', marginTop: '4px' }}>{errorPcs}</div> : null}
                {pcs !== null && pcs.length === 0 && busquedaPc.trim().length >= 2 && !errorPcs ? (
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Cargando computadores…</div>
                ) : null}
                {resultadosPc.length > 0 && (
                  <div style={s.resultados}>
                    {resultadosPc.map((e) => (
                      <button key={e.ref} type="button" onClick={() => agregarPc(e)} style={s.resultado}>
                        {e.foto ? <img src={fotoPc(e.foto)} alt="" style={{ ...s.mini, objectFit: 'contain', background: '#fff' }} /> : <span style={s.mini} />}
                        <span style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                          <span style={{ display: 'block', fontSize: '14px', fontWeight: 600 }}>{e.nombre}</span>
                          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                            Ref. {e.ref} · {e.tipo} · Bajo pedido
                          </span>
                        </span>
                        <strong style={{ fontSize: '14px' }}>{pesos(e.precio)}</strong>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {lineas.length === 0 ? (
                <p style={{ color: 'var(--text-secondary)', fontSize: '14px', margin: '16px 0 0' }}>
                  Busca un producto arriba y tócalo para agregarlo (Enter agrega el primero).
                </p>
              ) : (
                <div style={{ marginTop: '12px' }}>
                  {lineas.map((l, i) => {
                    const prod = l.producto_id ? stockPorId.get(Number(l.producto_id)) : null;
                    const sinStock = prod && prod.es_inventariable !== false && Number(prod.stock) < Number(l.cantidad);
                    const info = infoPorClave.get(l.clave) || {};
                    return (
                      <div key={l.clave} style={{ ...s.linea, ...(info.alternativa ? { opacity: 0.85 } : null) }}>
                        {l.grupo ? (
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '6px' }}>
                            {info.opcion ? (
                              <span style={{ ...s.chipOpcion, ...(info.alternativa ? s.chipOpcionB : null) }}>
                                Opción {info.opcion}{info.alternativa ? ' · no suma al total' : ''}
                              </span>
                            ) : null}
                            <span>📋 Pidió: {l.grupo}</span>
                            <button type="button" onClick={() => cambiarLinea(l.clave, { grupo: '' })} style={{ ...s.btnLink, fontSize: '12px' }}>
                              Quitar del pedido
                            </button>
                          </div>
                        ) : null}
                        <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                          {l.imagen_key ? (
                            <img src={`/api/imagenes/${l.imagen_key}`} alt="" style={s.foto} />
                          ) : l.pc?.foto ? (
                            <img src={fotoPc(l.pc.foto)} alt="" style={{ ...s.foto, objectFit: 'contain', background: '#fff' }} />
                          ) : (
                            <span style={{ ...s.foto, display: 'grid', placeItems: 'center', color: 'var(--text-secondary)', fontSize: '11px' }}>{l.producto_id ? '' : l.pc ? 'PC' : 'Libre'}</span>
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <input
                              value={l.nombre}
                              onChange={(e) => cambiarLinea(l.clave, { nombre: e.target.value })}
                              placeholder="Descripción"
                              style={{ ...s.input, fontWeight: 600 }}
                              aria-label="Nombre en la cotización"
                            />
                            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '3px' }}>
                              {l.producto_id ? `Ref. ${l.referencia}` : l.pc ? `Computador del catálogo · Ref. ${l.referencia} · bajo pedido` : 'Línea libre'}
                              {prod && prod.es_inventariable !== false ? ` · Stock ${Number(prod.stock) || 0}` : ''}
                              {sinStock && <span style={{ color: '#c0392b', fontWeight: 600 }}> · No alcanza el stock</span>}
                            </div>
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <button type="button" onClick={() => mover(l.clave, -1)} disabled={i === 0} style={s.btnMini} aria-label="Subir">▲</button>
                            <button type="button" onClick={() => mover(l.clave, 1)} disabled={i === lineas.length - 1} style={s.btnMini} aria-label="Bajar">▼</button>
                          </div>
                          <button type="button" onClick={() => quitarLinea(l.clave)} style={{ ...s.btnMini, color: '#c0392b' }} aria-label="Quitar">✕</button>
                        </div>
                        {l.pcBase && (l.pcBase.mejoras.ram.length > 0 || l.pcBase.mejoras.ssd.length > 0) ? (
                          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                            {l.pcBase.mejoras.ram.length > 0 ? (
                              <label style={{ ...s.etiqueta, flex: '1 1 180px' }}>
                                Memoria RAM
                                <select value={l.pcBase.ram} onChange={(e) => cambiarMejoraPc(l.clave, 'ram', e.target.value)} style={s.input}>
                                  <option value="">La que trae (incluida)</option>
                                  {l.pcBase.mejoras.ram.map((o) => (
                                    <option key={o.key} value={o.key}>Subir a {o.label} (+{pesos(o.precio)})</option>
                                  ))}
                                </select>
                              </label>
                            ) : null}
                            {l.pcBase.mejoras.ssd.length > 0 ? (
                              <label style={{ ...s.etiqueta, flex: '1 1 180px' }}>
                                Disco
                                <select value={l.pcBase.ssd} onChange={(e) => cambiarMejoraPc(l.clave, 'ssd', e.target.value)} style={s.input}>
                                  <option value="">El que trae (incluido)</option>
                                  {l.pcBase.mejoras.ssd.map((o) => (
                                    <option key={o.key} value={o.key}>Subir a {o.label} (+{pesos(o.precio)})</option>
                                  ))}
                                </select>
                              </label>
                            ) : null}
                          </div>
                        ) : null}
                        <div className="cot-numeros" style={s.numeros}>
                          <label style={s.etiqueta}>
                            Cant.
                            <input type="number" min="1" step="1" value={l.cantidad} onChange={(e) => cambiarLinea(l.clave, { cantidad: e.target.value })} style={s.input} />
                          </label>
                          <label style={s.etiqueta}>
                            Precio unit.
                            <input type="number" min="0" step="1" value={l.precio_unitario} onChange={(e) => cambiarLinea(l.clave, { precio_unitario: e.target.value })} style={s.input} />
                          </label>
                          <label style={s.etiqueta}>
                            Desc. %
                            <input type="number" min="0" max="100" step="1" value={l.descuento_pct} onChange={(e) => cambiarLinea(l.clave, { descuento_pct: e.target.value })} style={s.input} />
                          </label>
                          <div style={{ ...s.etiqueta, textAlign: 'right' }}>
                            Total
                            <strong style={{ display: 'block', fontSize: '16px', marginTop: '8px' }}>{pesos(totalLinea(l))}</strong>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div style={{ minWidth: 0 }}>
            <div style={s.card}>
              <h3 style={s.titulo}>Cliente</h3>
              <div style={{ display: 'grid', gap: '8px' }}>
                <input value={cliente.cliente_nombre} onChange={(e) => { setCliente({ ...cliente, cliente_nombre: e.target.value }); marcar(); }} placeholder="Nombre o empresa" style={s.input} />
                <input value={cliente.cliente_documento} onChange={(e) => { setCliente({ ...cliente, cliente_documento: e.target.value }); marcar(); }} placeholder="Cédula / NIT (opcional)" style={s.input} />
                <input value={cliente.cliente_telefono} onChange={(e) => { setCliente({ ...cliente, cliente_telefono: e.target.value }); marcar(); }} placeholder="Celular (opcional)" inputMode="tel" style={s.input} />
                <input value={cliente.cliente_email} onChange={(e) => { setCliente({ ...cliente, cliente_email: e.target.value }); marcar(); }} placeholder="Correo (opcional)" inputMode="email" style={s.input} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: '8px', marginTop: '10px' }}>
                <label style={s.etiqueta}>
                  Atendido por
                  <select value={vendedor} onChange={(e) => { setVendedor(e.target.value); marcar(); }} style={s.input}>
                    <option value="">—</option>
                    {vendedor && !vendedores.some((v) => v.nombre === vendedor) && <option value={vendedor}>{vendedor}</option>}
                    {vendedores.map((v) => (
                      <option key={v.id} value={v.nombre}>{v.nombre}</option>
                    ))}
                  </select>
                </label>
                <label style={s.etiqueta}>
                  Válida (días)
                  <input type="number" min="1" max="365" value={validez} onChange={(e) => { setValidez(e.target.value); marcar(); }} style={s.input} />
                </label>
              </div>
              <label style={{ ...s.etiqueta, display: 'block', marginTop: '10px' }}>
                Condiciones / notas (salen en el PDF)
                <textarea value={notas} onChange={(e) => { setNotas(e.target.value); marcar(); }} rows={3} style={{ ...s.input, resize: 'vertical' }} />
              </label>
              <label style={{ ...s.etiqueta, display: 'block', marginTop: '10px' }}>
                Medios de pago (salen en el PDF; vacío = no salen)
                <textarea value={mediosPago} onChange={(e) => { setMediosPago(e.target.value); setMensajeMedios(''); marcar(); }} rows={3} style={{ ...s.input, resize: 'vertical' }} />
              </label>
              <button type="button" onClick={guardarMediosPredeterminados} style={{ ...s.btnLink, fontSize: '12px', marginTop: '4px' }}>
                Usar estos medios de pago en todas las cotizaciones nuevas
              </button>
              {mensajeMedios ? <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>{mensajeMedios}</div> : null}
            </div>

            <div style={{ ...s.card, ...s.tarjetaTotal }}>
              <div style={s.filaTotal}><span>Subtotal</span><span>{pesos(subtotal)}</span></div>
              {subtotal - total > 0 && (
                <div style={{ ...s.filaTotal, color: '#ff6fae' }}><span>Descuentos</span><span>- {pesos(subtotal - total)}</span></div>
              )}
              <div style={{ ...s.filaTotal, fontSize: '22px', fontWeight: 800, marginTop: '6px' }}>
                <span>TOTAL</span>
                <span style={{ color: '#19c3ff' }}>{pesos(total)}</span>
              </div>
              {hayOpciones && (
                <div style={{ fontSize: '12px', color: '#a3aec2', marginTop: '4px' }}>
                  Incluye la opción A de cada producto con varias opciones (las demás no suman).
                </div>
              )}
              <div style={{ fontSize: '12px', color: '#a3aec2', marginTop: '4px' }}>{lineas.length} producto{lineas.length === 1 ? '' : 's'}</div>
              <label style={{ display: 'block', fontSize: '12px', color: '#a3aec2', marginTop: '12px' }}>
                Texto debajo del total (sale en el PDF; vacío = nada)
                <input
                  value={notaTotal}
                  onChange={(e) => {
                    setNotaTotal(e.target.value);
                    try { localStorage.setItem('cotizacionNotaTotal', e.target.value); } catch {}
                    marcar();
                  }}
                  style={{ ...s.input, marginTop: '4px', background: '#0f1626', color: '#fff', borderColor: '#2a3550' }}
                />
              </label>
            </div>

            <div style={s.card}>
              {error && <p style={{ color: '#c0392b', margin: '0 0 10px' }}>{error}</p>}
              {mensaje && <p style={{ color: '#0b7a3e', margin: '0 0 10px' }}>{mensaje}</p>}
              <div style={{ display: 'grid', gap: '8px' }}>
                <button type="button" onClick={guardar} disabled={!!trabajando || (!cambios && !!guardada)} style={s.btnSecundario}>
                  {trabajando === 'guardar' ? 'Guardando…' : guardada && !cambios ? '✓ Guardada' : '💾 Guardar'}
                </button>
                <button type="button" onClick={() => pdf('descargar')} disabled={!!trabajando || !lineas.length} style={s.btnPrimario}>
                  {trabajando === 'descargar' ? 'Creando PDF…' : '📄 Descargar PDF'}
                </button>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button type="button" onClick={() => pdf('ver')} disabled={!!trabajando || !lineas.length} style={s.btnSecundario}>
                    👁 Ver PDF
                  </button>
                  <button type="button" onClick={() => pdf('compartir')} disabled={!!trabajando || !lineas.length} style={s.btnSecundario}>
                    📤 Compartir
                  </button>
                </div>
                {wa && (
                  <a href={wa} target="_blank" rel="noopener noreferrer" style={{ ...s.btnSecundario, textAlign: 'center', textDecoration: 'none', color: 'inherit' }}>
                    💬 Abrir chat de WhatsApp del cliente
                  </a>
                )}
              </div>
              {!empresa.telefono && (
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '10px 0 0' }}>
                  Tip: en Configuraciones → Datos de la empresa pon el teléfono/WhatsApp para que salga en el PDF.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
      <style>{`
        @media (min-width: 1000px) { .cot-rejilla { grid-template-columns: minmax(0, 1fr) 360px !important; } }
        @media (max-width: 600px) { .cot-numeros { padding-left: 0 !important; grid-template-columns: 1fr 1fr !important; } }
      `}</style>
    </Shell>
  );
}

const s = {
  rejilla: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: '0 20px', alignItems: 'start' },
  card: { background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '18px', marginBottom: '16px' },
  titulo: { margin: '0 0 12px', fontSize: '16px' },
  input: { width: '100%', padding: '9px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '14px', boxSizing: 'border-box', background: '#fff', marginTop: '0' },
  etiqueta: { fontSize: '12px', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '4px' },
  resultados: { position: 'absolute', zIndex: 20, left: 0, right: 0, top: 'calc(100% + 4px)', background: '#fff', border: '1px solid var(--border)', borderRadius: '10px', boxShadow: '0 10px 30px rgba(0,0,0,.12)', maxHeight: '420px', overflowY: 'auto' },
  resultado: { display: 'flex', gap: '10px', alignItems: 'center', width: '100%', padding: '8px 10px', border: 'none', borderBottom: '1px solid var(--border)', background: '#fff', cursor: 'pointer' },
  mini: { width: 40, height: 40, objectFit: 'contain', borderRadius: 6, background: '#f3f5f9', flexShrink: 0, display: 'inline-block' },
  foto: { width: 52, height: 52, objectFit: 'contain', borderRadius: 8, background: '#fff', border: '1px solid var(--border)', flexShrink: 0 },
  linea: { padding: '12px 0', borderTop: '1px solid var(--border)' },
  numeros: { display: 'grid', gridTemplateColumns: '70px 1fr 70px 1fr', gap: '8px', marginTop: '8px', paddingLeft: '62px' },
  btnMini: { border: '1px solid var(--border)', background: '#fff', borderRadius: '6px', cursor: 'pointer', fontSize: '11px', padding: '3px 7px', lineHeight: 1 },
  btnLink: { border: 'none', background: 'none', padding: 0, color: 'var(--teal-dark)', cursor: 'pointer', fontSize: '13px', textAlign: 'left' },
  btnPrimario: { padding: '11px 16px', borderRadius: '8px', border: 'none', background: 'var(--teal)', color: '#fff', cursor: 'pointer', fontWeight: 700, fontSize: '15px' },
  btnSecundario: { padding: '10px 14px', borderRadius: '8px', border: '1px solid var(--border)', background: '#fff', cursor: 'pointer', fontSize: '14px' },
  chipOpcion: { background: '#e0f7ff', color: '#0b6b8f', fontWeight: 700, borderRadius: '999px', padding: '2px 9px' },
  chipOpcionB: { background: '#f3f5f9', color: '#5b6577' },
  tarjetaTotal: { background: '#0b0f1a', color: '#fff', borderColor: '#0b0f1a', borderBottom: '3px solid #ff2e88' },
  filaTotal: { display: 'flex', justifyContent: 'space-between', gap: '10px', fontSize: '14px', padding: '2px 0' },
};
