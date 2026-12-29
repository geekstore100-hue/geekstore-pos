'use client';

import { useEffect, useRef, useState } from 'react';
import Shell from '../../components/Shell';
import { descargarExcelEtiquetas } from '../../lib/etiquetasOpenLabel';
import { useRecargarAlVolver } from '../../lib/recargarAlVolver';

let contadorKey = 0;
function nuevaLinea() {
  contadorKey += 1;
  return {
    _key: contadorKey,
    producto_id: '',
    busquedaProducto: '',
    costo: 0,
    objetivo: 'incrementar',
    cantidad: '',
  };
}

export default function AjustesInventarioPage() {
  const [productos, setProductos] = useState([]);
  const [bodegas, setBodegas] = useState([]);
  const [bodegaId, setBodegaId] = useState('');
  const [stockPorProducto, setStockPorProducto] = useState({});
  // Stock en "Bodega Distribuidor" para cada producto, sin importar cuál
  // bodega esté seleccionada arriba para el ajuste. Nelson pidió esto:
  // cuando arma un ajuste a mano (no desde "Confirmar" en Reabastecimiento)
  // no tenía cómo saber cuántas unidades había disponibles para traer desde
  // Distribuidor, así que no sabía qué cantidad poner en cada línea.
  const [stockDistribuidorPorProducto, setStockDistribuidorPorProducto] = useState({});
  const [ajustesRecientes, setAjustesRecientes] = useState([]);
  const [filas, setFilas] = useState([nuevaLinea()]);
  const [filaBuscando, setFilaBuscando] = useState(null);
  const [observaciones, setObservaciones] = useState('');
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [guardando, setGuardando] = useState(false);

  // Cuando se llega aquí desde "Confirmar" en Reabastecimiento, este ajuste
  // en realidad es la mitad de un traspaso: la mercancía sale de esta otra
  // bodega y llega a la que se seleccione abajo. Se guarda para mandarlo al
  // servidor al guardar, y para mostrar el aviso en pantalla.
  const [traspasoOrigen, setTraspasoOrigen] = useState(null); // {id, nombre}

  // Edición de un ajuste ya guardado (botón "Editar" en Ajustes recientes):
  // se carga en este mismo formulario. efectoAnterior = cuánto movió el
  // ajuste guardado el stock de cada producto (ej. -2), para mostrar la
  // cantidad "sin este ajuste" y calcular bien la cantidad final.
  const [editando, setEditando] = useState(null); // { id, efectoAnterior: { [producto_id]: n } }
  const [cargandoEdicion, setCargandoEdicion] = useState(false);
  // Último ajuste guardado, para ofrecer el enlace de imprimir.
  const [ultimoAjusteId, setUltimoAjusteId] = useState(null);
  // Stickers de OpenLabel (nov 2026): Excel con una fila por unidad
  // INCREMENTADA del ajuste (lib/etiquetasOpenLabel.js, el mismo de Facturas
  // de compra). ultimoAjusteEtiquetas también sirve para los traspasos.
  const [ultimoAjusteEtiquetas, setUltimoAjusteEtiquetas] = useState(null);
  const [etiquetasId, setEtiquetasId] = useState(null);
  const [avisoEtiquetas, setAvisoEtiquetas] = useState(null); // { texto, donde: 'form' | 'lista' }
  const formularioRef = useRef(null);

  useEffect(() => {
    try {
      const crudo = sessionStorage.getItem('geekstore_traspaso_pendiente');
      if (!crudo) return;
      sessionStorage.removeItem('geekstore_traspaso_pendiente');
      const datos = JSON.parse(crudo);
      if (!datos || !Array.isArray(datos.items) || datos.items.length === 0) return;

      setBodegaId(String(datos.bodega_destino_id));
      setObservaciones(datos.observaciones || '');
      setTraspasoOrigen({ id: datos.bodega_origen_id, nombre: datos.bodega_origen_nombre });
      setFilas(
        datos.items.map((it) => {
          contadorKey += 1;
          return {
            _key: contadorKey,
            producto_id: String(it.producto_id),
            busquedaProducto: `${it.referencia} - ${it.nombre}`,
            costo: Number(it.costo) || 0,
            objetivo: 'incrementar',
            cantidad: String(it.cantidad),
          };
        })
      );
    } catch {
      // Si el contenido guardado está corrupto, simplemente se ignora y la
      // pantalla arranca vacía como siempre.
    }
  }, []);

  // Acceso restringido con la clave de administrador (Configuraciones >
  // Seguridad). Si todavía no se ha creado ninguna clave, no se bloquea nada.
  const [verificandoAcceso, setVerificandoAcceso] = useState(true);
  const [accesoPermitido, setAccesoPermitido] = useState(false);
  const [claveIngresada, setClaveIngresada] = useState('');
  const [errorClave, setErrorClave] = useState('');
  const [verificandoClave, setVerificandoClave] = useState(false);
  // Dic 2026: recordar este celular/computador 30 días (cookie firmada).
  const [recordar, setRecordar] = useState(true);
  const [recordado, setRecordado] = useState(false);

  async function olvidarDispositivo() {
    await fetch('/api/configuracion/clave-admin/verificar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ olvidar: true }),
    }).catch(() => {});
    setRecordado(false);
    setAccesoPermitido(false);
  }

  async function verificarAcceso(e) {
    if (e) e.preventDefault();
    setErrorClave('');
    setVerificandoClave(true);
    const res = await fetch('/api/configuracion/clave-admin/verificar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clave: claveIngresada, recordar }),
    });
    const data = await res.json();
    setVerificandoClave(false);
    if (data.ok && data.valida) {
      setAccesoPermitido(true);
      setRecordado(Boolean(data.recordado));
    } else {
      setErrorClave(data.error || 'Clave incorrecta');
    }
  }

  useEffect(() => {
    (async () => {
      const res = await fetch('/api/configuracion/clave-admin/verificar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clave: '' }),
      });
      const data = await res.json();
      // Si no hay clave configurada, la verificación con clave vacía ya viene
      // como válida (no hay nada que bloquear todavía).
      if (data.ok && data.valida) {
        setAccesoPermitido(true);
        setRecordado(Boolean(data.recordado));
      }
      setVerificandoAcceso(false);
    })();
  }, []);

  async function cargarTodo() {
    const [rProd, rBod, rAjustes] = await Promise.all([
      fetch('/api/productos'),
      fetch('/api/bodegas'),
      fetch('/api/ajustes-inventario'),
    ]);
    const dProd = await rProd.json();
    const dBod = await rBod.json();
    const dAjustes = await rAjustes.json();
    if (dProd.ok) setProductos(dProd.productos.filter((p) => p.activo));
    if (dBod.ok) {
      setBodegas(dBod.bodegas);
      setBodegaId((actual) => {
        if (actual) return actual;
        const principal = dBod.bodegas.find((b) => b.nombre === 'Principal');
        return String((principal || dBod.bodegas[0])?.id || '');
      });
      const distribuidor = dBod.bodegas.find((b) => b.nombre === 'Bodega Distribuidor');
      if (distribuidor) {
        const rStockDist = await fetch(`/api/stock?bodega_id=${distribuidor.id}`);
        const dStockDist = await rStockDist.json();
        if (dStockDist.ok) {
          const mapa = {};
          dStockDist.stock.forEach((s) => {
            mapa[s.producto_id] = Number(s.cantidad);
          });
          setStockDistribuidorPorProducto(mapa);
        }
      }
    }
    if (dAjustes.ok) setAjustesRecientes(dAjustes.ajustes);
  }

  // Dic 2026: un producto creado en otra pestaña no aparecía en el buscador
  // hasta recargar la página (y se perdía el ajuste sin guardar). Ahora la
  // lista de productos se vuelve a pedir al regresar a esta pestaña, y
  // también cuando una búsqueda no encuentra nada. Lo escrito en el ajuste
  // no se toca.
  const pidiendoProductos = useRef(false);
  const ultimaBusquedaVacia = useRef(0);
  async function refrescarProductos() {
    if (pidiendoProductos.current) return;
    pidiendoProductos.current = true;
    try {
      const r = await fetch('/api/productos', { cache: 'no-store' });
      const d = await r.json();
      if (d.ok) setProductos(d.productos.filter((p) => p.activo));
    } catch {
      /* se queda con la lista que tenía */
    } finally {
      pidiendoProductos.current = false;
    }
  }
  useRecargarAlVolver(refrescarProductos);

  function stockDistribuidorDe(fila) {
    if (!fila.producto_id) return null;
    return stockDistribuidorPorProducto[fila.producto_id] ?? 0;
  }

  async function cargarStock(bId) {
    if (!bId) {
      setStockPorProducto({});
      return;
    }
    const res = await fetch(`/api/stock?bodega_id=${bId}`);
    const data = await res.json();
    if (data.ok) {
      const mapa = {};
      data.stock.forEach((s) => {
        mapa[s.producto_id] = Number(s.cantidad);
      });
      setStockPorProducto(mapa);
    }
  }

  useEffect(() => {
    cargarTodo();
  }, []);

  useEffect(() => {
    if (bodegaId) cargarStock(bodegaId);
  }, [bodegaId]);

  function actualizarFila(key, campo, valor) {
    setFilas((prev) => prev.map((f) => (f._key === key ? { ...f, [campo]: valor } : f)));
  }

  // La tabla de productos ahora se puede deslizar horizontalmente en celular
  // (className "pos-tabla-scroll" más abajo), pero eso trae un efecto
  // secundario: el navegador, apenas un contenedor puede deslizarse en un
  // eje, recorta cualquier cosa que se salga de él también en el otro eje —
  // así que la lista de resultados (que antes "flotaba" libremente debajo
  // del campo de búsqueda con position:absolute) quedaba cortada a la mitad.
  // La solución es calcular la posición real del campo en la pantalla
  // (getBoundingClientRect) y dibujar la lista con position:fixed en esas
  // coordenadas — así ya no depende del contenedor que se puede deslizar y
  // no se corta.
  const inputsBusqueda = useRef({});
  const [posicionDropdown, setPosicionDropdown] = useState(null);

  function actualizarPosicionDropdown(key) {
    const el = inputsBusqueda.current[key];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPosicionDropdown({ top: rect.bottom, left: rect.left, width: rect.width });
  }

  function buscarEnFila(key, texto) {
    setFilas((prev) => prev.map((f) => (f._key === key ? { ...f, busquedaProducto: texto, producto_id: '' } : f)));
    setFilaBuscando(key);
    actualizarPosicionDropdown(key);
  }

  function resultadosPara(texto) {
    const q = texto.trim().toLowerCase();
    if (!q) return productos.slice(0, 8);
    const encontrados = productos.filter((p) => p.referencia.toLowerCase().includes(q) || p.nombre.toLowerCase().includes(q)).slice(0, 8);
    // Sin resultados: puede ser un producto recién creado. Se pide la lista
    // otra vez (máximo cada 4 segundos) y la búsqueda se actualiza sola.
    if (!encontrados.length && q.length >= 3 && Date.now() - ultimaBusquedaVacia.current > 4000) {
      ultimaBusquedaVacia.current = Date.now();
      setTimeout(refrescarProductos, 0);
    }
    return encontrados;
  }

  // Dic 2026: "🔧 Ajustar stock" desde Inventario (celular) abre esta
  // pantalla con ?ref=<referencia>: el producto queda escogido en la primera
  // fila, listo para poner la cantidad.
  const refInicial = useRef(null);
  useEffect(() => {
    if (refInicial.current === null) {
      try {
        refInicial.current = new URLSearchParams(window.location.search).get('ref') || '';
      } catch {
        refInicial.current = '';
      }
    }
    const ref = refInicial.current;
    if (!ref || !productos.length) return;
    const p = productos.find((x) => String(x.referencia) === ref);
    refInicial.current = '';
    if (!p) return;
    setFilas((prev) => {
      const vacia = prev.find((f) => !f.producto_id && !f.busquedaProducto);
      const base = vacia || nuevaLinea();
      const fila = { ...base, producto_id: String(p.id), busquedaProducto: `${p.referencia} - ${p.nombre}`, costo: Number(p.precio_costo) || 0 };
      return vacia ? prev.map((f) => (f._key === vacia._key ? fila : f)) : [...prev, fila];
    });
  }, [productos]);

  function seleccionarProducto(key, producto) {
    setFilas((prev) =>
      prev.map((f) =>
        f._key === key
          ? {
              ...f,
              producto_id: String(producto.id),
              busquedaProducto: `${producto.referencia} - ${producto.nombre}`,
              costo: Number(producto.precio_costo) || 0,
            }
          : f
      )
    );
    setFilaBuscando(null);
  }

  // Nov 2026: la casilla para buscar un producto NUEVO va siempre al final
  // de la lista. Cada vez que se elige un producto, si ya no queda ninguna
  // fila vacía, se agrega una al final (y "+ Agregar otro producto" lleva a
  // esa misma casilla en vez de crear otra).
  useEffect(() => {
    const vacias = filas.filter((f) => !f.producto_id);
    const ultima = filas[filas.length - 1];
    if (filas.length && !vacias.length) {
      setFilas((prev) => [...prev, nuevaLinea()]);
    } else if (vacias.length && ultima && ultima.producto_id && !vacias.some((f) => f.busquedaProducto)) {
      // Una fila vacía quedó en medio (por ejemplo arriba): se pasa al final.
      setFilas((prev) => [...prev.filter((f) => f.producto_id), ...prev.filter((f) => !f.producto_id).slice(0, 1)]);
    }
  }, [filas]);

  function agregarFila() {
    const vacia = filas.find((f) => !f.producto_id);
    if (vacia) {
      inputsBusqueda.current[vacia._key]?.focus();
      return;
    }
    setFilas((prev) => [...prev, nuevaLinea()]);
  }

  async function etiquetasDeAjuste(ajusteId, donde = 'lista') {
    setEtiquetasId(ajusteId);
    setAvisoEtiquetas(null);
    const avisar = (texto) => setAvisoEtiquetas({ texto, donde });
    try {
      const res = await fetch(`/api/ajustes-inventario/${ajusteId}`);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'No se pudo leer el ajuste');
      const lineas = (data.items || [])
        .filter((it) => it.objetivo !== 'disminuir')
        .map((it) => {
          const p = productos.find((x) => String(x.id) === String(it.producto_id));
          return { referencia: it.referencia, nombre: it.nombre, cantidad: it.cantidad, precio_venta: p?.precio_venta };
        });
      if (!lineas.length) {
        avisar(`El ajuste #${ajusteId} no tiene productos incrementados (solo disminuciones): no hay stickers que imprimir.`);
        return;
      }
      const r = await descargarExcelEtiquetas(lineas, `etiquetas_openlabel_ajuste_${ajusteId}.xlsx`);
      avisar(
        r.sinPrecio.length
          ? `Excel de stickers del ajuste #${ajusteId} descargado (${r.filas} etiquetas). Ojo: sin precio de venta (salen en $0): ${r.sinPrecio.join(', ')}.`
          : `Excel de stickers del ajuste #${ajusteId} descargado (${r.filas} etiquetas). Ábrelo en OpenLabel para imprimir.`
      );
    } catch (e) {
      avisar(`No se pudo crear el Excel de stickers: ${e?.message || 'error'}`);
    } finally {
      setEtiquetasId(null);
    }
  }

  function quitarFila(key) {
    setFilas((prev) => (prev.length > 1 ? prev.filter((f) => f._key !== key) : prev));
  }

  function cantidadActualDe(fila) {
    if (!fila.producto_id) return 0;
    return stockPorProducto[fila.producto_id] ?? 0;
  }

  // Al editar, la "cantidad actual" ya incluye el ajuste tal como quedó
  // guardado. Para que la cuenta sea clara se muestra la cantidad SIN este
  // ajuste, y la final se calcula desde ahí.
  function cantidadBaseDe(fila) {
    const actual = cantidadActualDe(fila);
    if (!editando || !fila.producto_id) return actual;
    return actual - (editando.efectoAnterior[fila.producto_id] || 0);
  }

  function cantidadFinalDe(fila) {
    const base = cantidadBaseDe(fila);
    const cambio = Number(fila.cantidad) || 0;
    return fila.objetivo === 'incrementar' ? base + cambio : base - cambio;
  }

  async function editarAjuste(id) {
    setError('');
    setMensaje('');
    setUltimoAjusteId(null);
    setCargandoEdicion(true);
    const res = await fetch(`/api/ajustes-inventario/${id}`);
    const data = await res.json().catch(() => ({}));
    setCargandoEdicion(false);
    if (!data.ok) {
      setError(data.error || 'No se pudo cargar el ajuste');
      return;
    }
    const efectoAnterior = {};
    data.items.forEach((it) => {
      const signo = it.objetivo === 'disminuir' ? -1 : 1;
      efectoAnterior[it.producto_id] = (efectoAnterior[it.producto_id] || 0) + signo * Number(it.cantidad);
    });
    setTraspasoOrigen(null);
    setBodegaId(String(data.ajuste.bodega_id));
    setObservaciones(data.ajuste.observaciones || '');
    setFilas(
      data.items.length
        ? data.items.map((it) => {
            contadorKey += 1;
            return {
              _key: contadorKey,
              producto_id: String(it.producto_id),
              busquedaProducto: `${it.referencia} - ${it.nombre}`,
              costo: Number(it.precio_unitario) || 0,
              objetivo: it.objetivo,
              cantidad: String(it.cantidad),
            };
          })
        : [nuevaLinea()]
    );
    setEditando({ id: data.ajuste.id, efectoAnterior });
    cargarStock(String(data.ajuste.bodega_id));
    formularioRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // Disminuir quita valor del inventario: el total de esa fila va en
  // negativo (y en rojo), incrementar va en positivo.
  function totalAjustadoDe(fila) {
    const cambio = Number(fila.cantidad) || 0;
    const signo = fila.objetivo === 'disminuir' ? -1 : 1;
    return signo * (Number(fila.costo) || 0) * cambio;
  }

  function moneda(n) {
    const valor = Math.round(Number(n || 0));
    const texto = `$${Math.abs(valor).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`;
    return valor < 0 ? `-${texto}` : texto;
  }

  // Color del valor: rojo si es negativo (se quitó inventario).
  function colorValor(n) {
    return Number(n) < 0 ? { color: 'var(--danger)', fontWeight: 600 } : {};
  }

  const totalGeneral = filas.reduce((acc, f) => acc + totalAjustadoDe(f), 0);

  // Si este ajuste viene de un traspaso, la ventana para imprimir el
  // documento se abre ANTES del await (dentro del clic) para que el
  // navegador no la bloquee como popup; por eso se recibe ya abierta acá.
  async function guardar(ventanaImpresion) {
    setError('');
    setMensaje('');

    if (!bodegaId) {
      setError('Selecciona la bodega');
      if (ventanaImpresion) ventanaImpresion.close();
      return;
    }
    if (traspasoOrigen && String(traspasoOrigen.id) === String(bodegaId)) {
      setError('La bodega de destino no puede ser igual a la bodega de origen del traspaso');
      if (ventanaImpresion) ventanaImpresion.close();
      return;
    }
    const lineasValidas = filas.filter((f) => f.producto_id && Number(f.cantidad) > 0);
    if (lineasValidas.length === 0) {
      setError('Agrega al menos un producto con una cantidad mayor a 0');
      if (ventanaImpresion) ventanaImpresion.close();
      return;
    }
    // No se puede disminuir más de lo que hay (quedaría el inventario en
    // negativo). Se avisa aquí, antes de mandar nada, con los productos
    // que tienen el problema.
    const quedanNegativos = lineasValidas.filter((f) => cantidadFinalDe(f) < 0);
    if (quedanNegativos.length > 0) {
      const nombres = quedanNegativos
        .map((f) => productos.find((p) => String(p.id) === String(f.producto_id))?.nombre || `producto ${f.producto_id}`)
        .join(', ');
      setError(`No puedes disminuir más de lo que hay en la bodega. Revisa: ${nombres}`);
      if (ventanaImpresion) ventanaImpresion.close();
      return;
    }

    setGuardando(true);
    const itemsParaGuardar = lineasValidas.map((f) => ({
      producto_id: f.producto_id,
      objetivo: f.objetivo,
      cantidad: Number(f.cantidad),
    }));
    const res = editando
      ? await fetch(`/api/ajustes-inventario/${editando.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ observaciones, items: itemsParaGuardar }),
        })
      : await fetch('/api/ajustes-inventario', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            bodega_id: bodegaId,
            observaciones,
            bodega_origen_id: traspasoOrigen ? traspasoOrigen.id : undefined,
            items: itemsParaGuardar,
          }),
        });
    const data = await res.json().catch(() => ({ ok: false, error: 'No se pudo guardar el ajuste' }));
    setGuardando(false);

    if (!data.ok) {
      setError(data.error || 'No se pudo guardar el ajuste');
      if (ventanaImpresion) ventanaImpresion.close();
      return;
    }

    if (ventanaImpresion && data.traspasoId) {
      ventanaImpresion.location = `/traspasos/${data.traspasoId}/imprimir`;
    } else if (ventanaImpresion) {
      ventanaImpresion.close();
    }

    setMensaje(
      editando
        ? `Ajuste #${editando.id} corregido. El inventario quedó actualizado.`
        : data.traspasoId
          ? 'Ajuste guardado. Se abrió el documento del traspaso para imprimir y entregar al vendedor.'
          : `Ajuste #${data.ajusteId} guardado correctamente.`
    );
    setUltimoAjusteId(data.traspasoId ? null : data.ajusteId);
    setUltimoAjusteEtiquetas(editando ? editando.id : data.ajusteId || null);
    setAvisoEtiquetas(null);
    setFilas([nuevaLinea()]);
    setObservaciones('');
    setTraspasoOrigen(null);
    setEditando(null);
    cargarTodo();
    cargarStock(bodegaId);
  }

  function onClickGuardar() {
    // La ventana se abre de forma síncrona dentro del clic (antes del
    // fetch), que es la única manera de que el navegador no la bloquee.
    const ventanaImpresion = traspasoOrigen ? window.open('', '_blank') : null;
    guardar(ventanaImpresion);
  }

  function cancelar() {
    setFilas([nuevaLinea()]);
    setObservaciones('');
    setTraspasoOrigen(null);
    setEditando(null);
    setError('');
    setMensaje('');
    setUltimoAjusteId(null);
  }

  if (verificandoAcceso) {
    return (
      <Shell title="Ajustes de inventario">
        <p style={{ color: 'var(--text-secondary)' }}>Cargando...</p>
      </Shell>
    );
  }

  if (!accesoPermitido) {
    return (
      <Shell title="Ajustes de inventario">
        <div style={styles.candadoCard}>
          <h2 style={{ marginTop: 0 }}>Acceso restringido</h2>
          <p style={{ color: 'var(--text-secondary)' }}>
            Esta pantalla está protegida con la clave de administrador. Pídesela a quien la tenga para poder entrar.
          </p>
          <form onSubmit={verificarAcceso}>
            <label style={styles.labelCampo}>
              Clave de administrador
              <input
                type="password"
                value={claveIngresada}
                onChange={(e) => setClaveIngresada(e.target.value)}
                style={styles.inputCampo}
                autoFocus
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', margin: '4px 0 10px' }}>
              <input type="checkbox" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} />
              Recordar este dispositivo por 30 días
            </label>
            {errorClave && <p style={{ color: 'var(--danger)' }}>{errorClave}</p>}
            <button type="submit" disabled={verificandoClave} style={styles.btnPrimario}>
              {verificandoClave ? 'Verificando...' : 'Entrar'}
            </button>
          </form>
        </div>
      </Shell>
    );
  }

  return (
    <Shell title="Ajustes de inventario">
      <div style={{ ...styles.card, ...(editando ? styles.cardEditando : {}) }} ref={formularioRef}>
        <h2 style={{ marginTop: 0 }}>{editando ? `Editando ajuste de inventario #${editando.id}` : 'Nuevo ajuste de inventario'}</h2>
        {recordado ? (
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '-6px 0 10px' }}>
            🔓 Este dispositivo está recordado (no pide la clave por 30 días).{' '}
            <button type="button" onClick={olvidarDispositivo} style={{ border: 'none', background: 'none', padding: 0, color: 'var(--teal-dark)', textDecoration: 'underline', cursor: 'pointer', fontSize: '12px' }}>
              Olvidar este dispositivo
            </button>
          </p>
        ) : null}
        <p style={{ color: 'var(--text-secondary)', marginTop: '-8px' }}>
          Modifica las cantidades de los productos que tienes en la bodega seleccionada.
        </p>

        {editando && (
          <div style={styles.avisoEdicion}>
            Estás corrigiendo un ajuste que ya estaba guardado. Puedes cambiar cantidades, pasar de aumentar a
            disminuir, agregar o quitar productos y cambiar las observaciones. La columna "Cantidad sin este ajuste"
            muestra cuánto habría si este ajuste no existiera; al guardar, el inventario queda como si el ajuste
            siempre hubiera sido así. La bodega no se puede cambiar.
          </div>
        )}

        {traspasoOrigen && (
          <div style={styles.avisoTraspaso}>
            Este ajuste viene de un traspaso desde <strong>{traspasoOrigen.nombre}</strong>. Verifica las cantidades
            que realmente llegaron (columna "Cantidad actual" muestra lo que ya hay) antes de guardar — al guardar se
            descuenta el stock de esa bodega y se abre el documento para imprimir.
          </div>
        )}

        <div className="pos-grid2" style={styles.grid2}>
          <label style={styles.labelCampo}>
            Bodega *
            <select value={bodegaId} onChange={(e) => setBodegaId(e.target.value)} style={styles.inputCampo} disabled={Boolean(editando)}>
              <option value="">Seleccionar</option>
              {bodegas.map((b) => (
                <option key={b.id} value={b.id}>{b.nombre}</option>
              ))}
            </select>
          </label>
          <label style={styles.labelCampo}>
            Numeración
            <select value="ajuste" style={styles.inputCampo} disabled>
              <option value="ajuste">Ajuste de Inventario</option>
            </select>
          </label>
        </div>

        <label style={styles.labelCampo}>
          Observaciones
          <textarea
            value={observaciones}
            onChange={(e) => setObservaciones(e.target.value)}
            style={{ ...styles.inputCampo, minHeight: '50px' }}
          />
        </label>

        <h3 style={styles.subtitulo}>Productos a ajustar</h3>
        <div
          className="pos-tabla-scroll"
          onScroll={() => { if (filaBuscando) actualizarPosicionDropdown(filaBuscando); }}
        >
          <table className="aj-tabla" style={styles.tabla}>
            <thead>
              <tr style={{ background: 'var(--bg)' }}>
                <th style={styles.th}>Producto</th>
                <th style={styles.th}>Costo</th>
                <th style={styles.th}>{editando ? 'Cantidad sin este ajuste' : 'Cantidad actual'}</th>
                <th style={styles.th}>Disp. en Distribuidor</th>
                <th style={styles.th}>Objetivo</th>
                <th style={styles.th}>Cantidad</th>
                <th style={styles.th}>Cantidad final</th>
                <th style={styles.th}>Total ajustado</th>
                <th style={styles.th}></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f._key} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td data-label="Producto" className="aj-producto" style={{ ...styles.td, minWidth: '220px', position: 'relative' }}>
                    <input
                      ref={(el) => { inputsBusqueda.current[f._key] = el; }}
                      value={f.busquedaProducto}
                      onChange={(e) => buscarEnFila(f._key, e.target.value)}
                      onFocus={() => { setFilaBuscando(f._key); actualizarPosicionDropdown(f._key); }}
                      onBlur={() => setTimeout(() => setFilaBuscando((actual) => (actual === f._key ? null : actual)), 150)}
                      placeholder="Escribe referencia o nombre..."
                      style={styles.inputCampo}
                      disabled={!bodegaId}
                    />
                    {filaBuscando === f._key && posicionDropdown && (
                      <div
                        style={{
                          ...styles.listaResultados,
                          position: 'fixed',
                          top: posicionDropdown.top,
                          left: posicionDropdown.left,
                          width: posicionDropdown.width,
                          right: 'auto',
                        }}
                      >
                        {resultadosPara(f.busquedaProducto).map((p) => (
                          <div key={p.id} onMouseDown={() => seleccionarProducto(f._key, p)} style={styles.itemResultado}>
                            {p.referencia} — {p.nombre}
                          </div>
                        ))}
                        {resultadosPara(f.busquedaProducto).length === 0 && (
                          <div style={{ ...styles.itemResultado, color: 'var(--text-secondary)' }}>Sin resultados</div>
                        )}
                      </div>
                    )}
                  </td>
                  <td data-label="Costo" style={styles.td}>{f.producto_id ? moneda(f.costo) : '-'}</td>
                  <td data-label="Cantidad actual" style={styles.td}>{f.producto_id ? cantidadBaseDe(f) : '-'}</td>
                  <td data-label="En Distribuidor" style={styles.td}>{f.producto_id ? stockDistribuidorDe(f) : '-'}</td>
                  <td data-label="Objetivo" style={styles.td}>
                    <select
                      value={f.objetivo}
                      onChange={(e) => actualizarFila(f._key, 'objetivo', e.target.value)}
                      style={styles.inputCelda}
                    >
                      <option value="incrementar">Incrementar</option>
                      <option value="disminuir">Disminuir</option>
                    </select>
                  </td>
                  <td data-label="Cantidad" style={styles.td}>
                    <input
                      type="number"
                      min="0"
                      value={f.cantidad}
                      onChange={(e) => actualizarFila(f._key, 'cantidad', e.target.value)}
                      style={styles.inputCelda}
                    />
                  </td>
                  <td data-label="Cantidad final" style={{ ...styles.td, ...(f.producto_id ? colorValor(cantidadFinalDe(f)) : {}) }}>
                    {f.producto_id ? cantidadFinalDe(f) : '-'}
                    {f.producto_id && cantidadFinalDe(f) < 0 ? (
                      <div style={{ fontSize: '11px', fontWeight: 400 }}>No alcanza</div>
                    ) : null}
                  </td>
                  <td data-label="Total ajustado" style={{ ...styles.td, ...(f.producto_id ? colorValor(totalAjustadoDe(f)) : {}) }}>
                    {f.producto_id ? moneda(totalAjustadoDe(f)) : '-'}
                  </td>
                  <td className="aj-quitar" style={styles.td}>
                    <button type="button" onClick={() => quitarFila(f._key)} style={styles.btnQuitar}>×</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button type="button" onClick={agregarFila} style={styles.btnAgregarFila}>
            + Agregar otro producto
          </button>
        </div>

        {error && <p style={{ color: 'var(--danger)' }}>{error}</p>}
        {mensaje && (
          <p style={{ color: 'var(--teal-dark)' }}>
            {mensaje}
            {ultimoAjusteId ? (
              <>
                {' '}
                <a href={`/ajustes-inventario/${ultimoAjusteId}/imprimir`} target="_blank" rel="noreferrer" style={styles.enlaceAccion}>
                  Imprimir
                </a>
              </>
            ) : null}
            {ultimoAjusteEtiquetas ? (
              <>
                {' · '}
                <button
                  type="button"
                  onClick={() => etiquetasDeAjuste(ultimoAjusteEtiquetas, 'form')}
                  disabled={etiquetasId === ultimoAjusteEtiquetas}
                  style={{ ...styles.enlaceAccion, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
                >
                  {etiquetasId === ultimoAjusteEtiquetas ? 'Creando…' : '🏷️ Etiquetas OpenLabel'}
                </button>
              </>
            ) : null}
          </p>
        )}
        {avisoEtiquetas && avisoEtiquetas.donde === 'form' && <p style={{ color: 'var(--teal-dark)', fontSize: '14px' }}>{avisoEtiquetas.texto}</p>}

        <div style={styles.filaInferior}>
          <div style={{ flex: 1 }} />
          <div style={styles.resumen}>
            <div style={{ ...styles.filaResumen, fontWeight: 700 }}>
              <span>Total del ajuste</span>
              <span style={colorValor(totalGeneral)}>{moneda(totalGeneral)}</span>
            </div>
          </div>
        </div>

        <div style={styles.filaBotones}>
          <button type="button" onClick={cancelar} style={styles.btnSecundario}>
            {editando ? 'Cancelar edición' : 'Cancelar'}
          </button>
          <button type="button" onClick={onClickGuardar} disabled={guardando} style={styles.btnPrimario}>
            {guardando ? 'Guardando...' : editando ? `Guardar corrección del ajuste #${editando.id}` : traspasoOrigen ? 'Guardar e imprimir' : 'Guardar cambios'}
          </button>
        </div>
      </div>

      <h3 style={{ marginBottom: '10px' }}>Ajustes recientes</h3>
      {avisoEtiquetas && avisoEtiquetas.donde === 'lista' && <p style={{ color: 'var(--teal-dark)', fontSize: '14px', marginTop: 0 }}>{avisoEtiquetas.texto}</p>}
      <div className="pos-tabla-scroll" style={styles.tableCard}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
              <th style={styles.th}>N.°</th>
              <th style={styles.th}>Fecha</th>
              <th style={styles.th}>Bodega</th>
              <th style={styles.th}>Observaciones</th>
              <th style={styles.th}>Ítems</th>
              <th style={styles.th}>Total</th>
              <th style={styles.th}></th>
            </tr>
          </thead>
          <tbody>
            {ajustesRecientes.map((a) => (
              <tr key={a.id} style={{ borderBottom: '1px solid var(--border)' }}>
                <td style={styles.td}>#{a.id}</td>
                <td style={styles.td}>{new Date(a.creado_en).toLocaleString('es-CO')}</td>
                <td style={styles.td}>
                  {a.bodega_nombre || '-'}
                  {a.traspaso_origen_nombre && (
                    <div style={{ fontSize: '11px', color: 'var(--teal-dark)' }}>Traspaso desde {a.traspaso_origen_nombre}</div>
                  )}
                </td>
                <td style={styles.td}>{a.observaciones || '-'}</td>
                <td style={styles.td}>{a.items}</td>
                <td style={{ ...styles.td, ...colorValor(a.total) }}>{moneda(a.total)}</td>
                <td style={styles.td}>
                  {!a.traspaso_id && (
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <a href={`/ajustes-inventario/${a.id}/imprimir`} target="_blank" rel="noreferrer" style={styles.enlaceAccion}>
                        Ver / imprimir
                      </a>
                      <button
                        type="button"
                        onClick={() => editarAjuste(a.id)}
                        disabled={cargandoEdicion || guardando}
                        style={{ ...styles.enlaceAccion, border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}
                      >
                        {editando?.id === a.id ? 'Editando…' : 'Editar'}
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => etiquetasDeAjuste(a.id)}
                    disabled={etiquetasId === a.id}
                    title="Descarga el Excel para imprimir en OpenLabel los stickers de lo que entró en este ajuste"
                    style={{ ...styles.enlaceAccion, border: 'none', background: 'none', padding: 0, cursor: 'pointer', display: 'block', marginBottom: '4px' }}
                  >
                    {etiquetasId === a.id ? 'Creando…' : '🏷️ Etiquetas'}
                  </button>
                  {a.traspaso_id && (
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      <a href={`/traspasos/${a.traspaso_id}/imprimir`} target="_blank" rel="noreferrer" style={{ color: 'var(--teal-dark)', fontSize: '13px', fontWeight: 600, textDecoration: 'none' }}>
                        Ver / imprimir
                      </a>
                      {a.traspaso_estado_pago === 'pendiente' && (
                        <a href={`/traspasos/${a.traspaso_id}/editar`} style={{ color: 'var(--teal-dark)', fontSize: '13px', fontWeight: 600, textDecoration: 'none' }}>
                          Editar
                        </a>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {ajustesRecientes.length === 0 && (
              <tr>
                <td style={styles.td} colSpan={7}>Sin ajustes registrados.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}

const styles = {
  card: { background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '24px', marginBottom: '28px' },
  candadoCard: {
    background: '#fff',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: '24px',
    maxWidth: '380px',
  },
  subtitulo: { marginBottom: '10px' },
  cardEditando: { border: '2px solid var(--teal)' },
  avisoEdicion: {
    background: '#fff7e6',
    color: '#7a4b00',
    border: '1px solid #f3d19c',
    borderRadius: 'var(--radius)',
    padding: '10px 14px',
    fontSize: '13px',
    marginBottom: '16px',
  },
  enlaceAccion: { color: 'var(--teal-dark)', fontSize: '13px', fontWeight: 600, textDecoration: 'none' },
  avisoTraspaso: {
    background: 'var(--teal-light)',
    color: 'var(--teal-dark)',
    borderRadius: 'var(--radius)',
    padding: '10px 14px',
    fontSize: '13px',
    marginBottom: '16px',
  },
  // gridTemplateColumns se quitó de acá: ahora viene de la clase CSS
  // "pos-grid2" (globals.css), que en celular cambia a una sola columna.
  grid2: { gap: '16px', marginBottom: '4px', maxWidth: '600px' },
  labelCampo: { display: 'block', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '12px' },
  inputCampo: {
    display: 'block',
    width: '100%',
    padding: '9px',
    marginTop: '4px',
    borderRadius: '8px',
    border: '1px solid var(--border)',
    boxSizing: 'border-box',
    fontSize: '14px',
  },
  linkBtn: { border: 'none', background: 'none', color: 'var(--teal-dark)', cursor: 'pointer', fontSize: '13px', padding: 0, marginTop: '8px' },
  // Antes era un enlace de texto chiquito debajo de la tabla y pasaba
  // desapercibido — Nelson no encontraba cómo agregar un producto que se
  // le había olvidado. Ahora es un botón normal, igual de visible que
  // "Guardar cambios" o "Cancelar".
  btnAgregarFila: {
    display: 'block',
    marginTop: '12px',
    padding: '10px 16px',
    borderRadius: '8px',
    border: '1px dashed var(--teal)',
    background: 'var(--teal-light)',
    color: 'var(--teal-dark)',
    cursor: 'pointer',
    fontWeight: 600,
    fontSize: '14px',
  },
  tabla: { width: '100%', borderCollapse: 'collapse', marginTop: '8px' },
  th: { padding: '10px 8px', fontSize: '13px', color: 'var(--text-secondary)', textAlign: 'left' },
  td: { padding: '8px', fontSize: '14px', verticalAlign: 'top' },
  inputCelda: { width: '110px', padding: '8px', borderRadius: '6px', border: '1px solid var(--border)', boxSizing: 'border-box' },
  listaResultados: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    zIndex: 20,
    background: '#fff',
    border: '1px solid var(--border)',
    borderRadius: '8px',
    marginTop: '2px',
    maxHeight: '220px',
    overflowY: 'auto',
    boxShadow: '0 4px 12px rgba(0,0,0,0.08)',
  },
  itemResultado: { padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid var(--border)', fontSize: '13px' },
  btnQuitar: { border: 'none', background: 'none', color: 'var(--text-secondary)', cursor: 'pointer', fontSize: '16px' },
  filaInferior: { display: 'flex', gap: '24px', marginTop: '24px', alignItems: 'flex-start', flexWrap: 'wrap' },
  // Antes era un ancho fijo (280px) que en un celular angosto podía
  // desbordar un poco el contenedor; con width 100% + maxWidth se ve igual
  // en escritorio pero se encoge si hace falta en pantallas chiquitas.
  resumen: { width: '100%', maxWidth: '280px', flexShrink: 0, background: 'var(--bg)', borderRadius: 'var(--radius)', padding: '16px', boxSizing: 'border-box' },
  filaResumen: { display: 'flex', justifyContent: 'space-between', padding: '4px 0', fontSize: '14px' },
  filaBotones: { display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '16px', flexWrap: 'wrap' },
  btnSecundario: { padding: '10px 20px', borderRadius: '8px', border: '1px solid var(--border)', background: '#fff', cursor: 'pointer' },
  btnPrimario: { padding: '10px 20px', borderRadius: '8px', border: 'none', background: 'var(--teal)', color: '#fff', cursor: 'pointer', fontWeight: 600 },
  tableCard: { background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '8px 16px' },
};
