'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Shell from '../../../components/Shell';
import { useRecargarAlVolver } from '../../../lib/recargarAlVolver';
import { descargarExcelEtiquetas } from '../../../lib/etiquetasOpenLabel';
import { achicarFoto, dataUrlABlob, fotosAPdf, cabeEnUnaSubida } from '../../../lib/manifiestoFotos';
import { subirManifiesto, abrirManifiesto, MAXIMO_MB } from '../../../lib/manifiestoPartes';
import ModalProductoNuevo from '../../../components/ModalProductoNuevo';
import EditarFacturaCompra from '../../../components/EditarFacturaCompra';
import { TARIFAS_RETEICA, TARIFAS_VIEJAS } from '../../../lib/tarifasReteica';

// Fecha de HOY en hora de Colombia (AAAA-MM-DD). Antes usaba
// toISOString(), que da la fecha en hora UTC (5 horas adelante): después de
// las 7:00 p. m. ya daba la fecha de MAÑANA, y la vista de "hoy" salía vacía.
function hoyISO() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

const formVacio = {
  numero: '',
  proveedor_id: '',
  bodega_id: '',
  fecha_creacion: hoyISO(),
  fecha_vencimiento: '',
  retencion_porcentaje: 0,
  retencion_base: '',
  notas: '',
};

const proveedorVacio = { nombre: '', identificacion: '', telefono: '' };

export default function FacturasCompraPage() {
  const [facturas, setFacturas] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  const [proveedores, setProveedores] = useState([]);
  const [bodegas, setBodegas] = useState([]);
  const [productosTodos, setProductosTodos] = useState([]);

  const [mostrarForm, setMostrarForm] = useState(false);
  const [form, setForm] = useState(formVacio);
  const [items, setItems] = useState([]); // [{producto_id, referencia, nombre, cantidad, precio, descuento_porcentaje}]
  const [buscarTexto, setBuscarTexto] = useState('');
  // Crear un producto nuevo sin salir de la factura (oct 2026): abre el
  // formulario completo de Productos (ver components/ModalProductoNuevo.js).
  const [productoNuevo, setProductoNuevo] = useState(null); // { nombre } o null
  const [avisoProductoNuevo, setAvisoProductoNuevo] = useState('');
  const [buscarProveedor, setBuscarProveedor] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [errorForm, setErrorForm] = useState('');
  // Stickers de precio (Excel para OpenLabel), oct 2026.
  const [avisoEtiquetas, setAvisoEtiquetas] = useState('');
  const [etiquetasId, setEtiquetasId] = useState(null);

  const [mostrarNuevoProveedor, setMostrarNuevoProveedor] = useState(false);
  const [nuevoProveedor, setNuevoProveedor] = useState(proveedorVacio);
  const [guardandoProveedor, setGuardandoProveedor] = useState(false);

  const [detalleFactura, setDetalleFactura] = useState(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [pagandoId, setPagandoId] = useState(null);

  const [editandoRetencion, setEditandoRetencion] = useState(false);
  // Editar la factura completa (oct 2026): encabezado y productos.
  const [editandoFactura, setEditandoFactura] = useState(false);
  const [avisoEdicion, setAvisoEdicion] = useState('');
  const [retForm, setRetForm] = useState({ retencion_porcentaje: 0, retencion_base: 0, retencion_valor: 0 });
  const [guardandoRetencion, setGuardandoRetencion] = useState(false);
  const [errorRetencion, setErrorRetencion] = useState('');

  // Manifiestos de importación adjuntos a la factura de compra que está
  // abierta en el detalle — para que, si aduana pide el manifiesto de algo
  // que se importó, esté guardado junto con la factura y no perdido en
  // otro lado.
  const [manifiestos, setManifiestos] = useState([]);
  const [cargandoManifiestos, setCargandoManifiestos] = useState(false);
  const [subiendoManifiesto, setSubiendoManifiesto] = useState(false);
  const [errorManifiesto, setErrorManifiesto] = useState('');
  // Fotos del manifiesto tomadas con el celular, antes de subirlas (oct 2026):
  // se pueden tomar varias (una por hoja) y guardarlas como UN solo PDF.
  const [paginasManifiesto, setPaginasManifiesto] = useState([]); // { dataUrl, ancho, alto }
  const [estadoManifiesto, setEstadoManifiesto] = useState('');
  // Modo documento: blanco y negro con contraste (letra más legible). Si el
  // manifiesto tiene sellos a color que importen, se puede apagar.
  const [modoDocumentoManifiesto, setModoDocumentoManifiesto] = useState(true);
  const camaraManifiestoRef = useRef(null);
  const archivosManifiestoRef = useRef(null);

  async function cargarFacturas() {
    setCargando(true);
    try {
      const res = await fetch('/api/facturas-compra');
      const data = await res.json();
      if (data.ok) setFacturas(data.facturas);
      else setError(data.error || 'No se pudieron cargar las facturas de compra');
    } catch {
      setError('No se pudieron cargar las facturas de compra');
    } finally {
      setCargando(false);
    }
  }

  async function cargarProveedores() {
    const res = await fetch('/api/proveedores');
    const data = await res.json();
    if (data.ok) setProveedores(data.proveedores);
  }

  async function cargarBodegas() {
    const res = await fetch('/api/bodegas');
    const data = await res.json();
    if (data.ok) setBodegas(data.bodegas);
  }

  async function cargarProductos() {
    const res = await fetch('/api/productos');
    const data = await res.json();
    if (data.ok) setProductosTodos(data.productos);
  }
  // Dic 2026: si se crea un producto en otra pestaña, aparece al volver aquí.
  useRecargarAlVolver(cargarProductos);

  // Desde la ficha de un producto (pestaña "Facturas de compra") se llega
  // con ?ver=<id>: abre de una el detalle de esa factura.
  useEffect(() => {
    const ver = Number(new URLSearchParams(window.location.search).get('ver'));
    if (ver > 0) abrirDetalle(ver);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    cargarFacturas();
    cargarProveedores();
    cargarBodegas();
    cargarProductos();
  }, []);

  const resultadosBusqueda = useMemo(() => {
    // Sin tildes y por palabras: "microfono gamer" encuentra "Micrófono Gamer ...".
    const sinTildes = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const palabras = sinTildes(buscarTexto).trim().split(/\s+/).filter(Boolean);
    if (!palabras.length) return [];
    return productosTodos
      .filter((p) => p.activo !== false && p.es_inventariable !== false)
      .filter((p) => {
        const texto = sinTildes(`${p.nombre} ${p.referencia}`);
        return palabras.every((w) => texto.includes(w));
      })
      .slice(0, 8);
  }, [buscarTexto, productosTodos]);

  // Antes esto era un <select> con todos los proveedores de un solo tirón
  // (Nelson pidió poder escribir y que se vaya filtrando, como ya pasa acá
  // mismo con la búsqueda de productos, arriba).
  const resultadosProveedores = useMemo(() => {
    const texto = buscarProveedor.trim().toLowerCase();
    if (!texto) return [];
    return proveedores
      .filter(
        (p) => (p.nombre || '').toLowerCase().includes(texto) || (p.identificacion || '').toLowerCase().includes(texto)
      )
      .slice(0, 8);
  }, [buscarProveedor, proveedores]);

  function abrirForm() {
    setForm(formVacio);
    setItems([]);
    setBuscarTexto('');
    setBuscarProveedor('');
    setErrorForm('');
    setMostrarNuevoProveedor(false);
    setNuevoProveedor(proveedorVacio);
    setMostrarForm(true);
  }

  function cerrarForm() {
    setMostrarForm(false);
  }

  function agregarItem(producto) {
    setItems((actual) => {
      const yaEsta = actual.find((it) => it.producto_id === producto.id);
      if (yaEsta) {
        return actual.map((it) => (it.producto_id === producto.id ? { ...it, cantidad: it.cantidad + 1 } : it));
      }
      return [
        ...actual,
        {
          producto_id: producto.id,
          referencia: producto.referencia,
          nombre: producto.nombre,
          cantidad: 1,
          precio: Number(producto.precio_costo) || '',
          descuento_porcentaje: 0,
          // Nov 2026: precio de venta de hoy y el NUEVO (vacío = no cambia).
          venta_hoy: Math.round(Number(producto.precio_venta) || 0),
          venta_nueva: '',
        },
      ];
    });
    setBuscarTexto('');
  }

  function actualizarItem(productoId, campo, valor) {
    setItems((actual) =>
      actual.map((it) => (it.producto_id === productoId ? { ...it, [campo]: valor } : it))
    );
  }

  function quitarItem(productoId) {
    setItems((actual) => actual.filter((it) => it.producto_id !== productoId));
  }

  const subtotal = useMemo(
    () =>
      items.reduce((acc, it) => {
        const precio = Number(it.precio) || 0;
        const cantidad = Number(it.cantidad) || 0;
        const descuento = Number(it.descuento_porcentaje) || 0;
        return acc + precio * cantidad * (1 - descuento / 100);
      }, 0),
    [items]
  );
  // La base de la retención la escribe Nelson a mano (NO se calcula sola a
  // partir del subtotal), por si solo aplica a una parte de la compra.
  const retencionValor = useMemo(
    () => (Number(form.retencion_base) || 0) * (Number(form.retencion_porcentaje) / 100),
    [form.retencion_base, form.retencion_porcentaje]
  );
  const totalFactura = subtotal;
  const porPagar = totalFactura - retencionValor;

  async function crearProveedor() {
    setErrorForm('');
    if (!nuevoProveedor.nombre.trim()) {
      setErrorForm('Escribe el nombre del proveedor');
      return;
    }
    setGuardandoProveedor(true);
    try {
      const res = await fetch('/api/proveedores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nuevoProveedor),
      });
      const data = await res.json();
      if (!data.ok) {
        setErrorForm(data.error || 'No se pudo crear el proveedor');
        return;
      }
      setProveedores((actual) => [...actual, data.proveedor].sort((a, b) => a.nombre.localeCompare(b.nombre)));
      setForm((f) => ({ ...f, proveedor_id: String(data.proveedor.id) }));
      setMostrarNuevoProveedor(false);
      setNuevoProveedor(proveedorVacio);
    } catch {
      setErrorForm('No se pudo crear el proveedor');
    } finally {
      setGuardandoProveedor(false);
    }
  }

  async function guardarFactura() {
    setErrorForm('');
    if (!form.proveedor_id) {
      setErrorForm('Selecciona el proveedor');
      return;
    }
    if (!form.bodega_id) {
      setErrorForm('Selecciona la bodega que recibe la mercancía');
      return;
    }
    if (items.length === 0) {
      setErrorForm('Agrega al menos un producto');
      return;
    }
    const itemInvalido = items.find((it) => !it.cantidad || it.cantidad <= 0 || !it.precio || it.precio <= 0);
    if (itemInvalido) {
      setErrorForm(`Revisa la cantidad y el precio de "${itemInvalido.nombre}"`);
      return;
    }
    if (Number(form.retencion_porcentaje) > 0 && !(Number(form.retencion_base) > 0)) {
      setErrorForm('Escribe la base sobre la que se calcula la retención de ReteICA');
      return;
    }
    // Cambios de precio de venta (solo los que de verdad cambian).
    const cambiosVenta = items
      .filter((it) => String(it.venta_nueva ?? '').trim() !== '' && Math.round(Number(it.venta_nueva)) !== it.venta_hoy)
      .map((it) => ({ ...it, nuevo: Math.round(Number(it.venta_nueva)) }));
    const ventaInvalida = cambiosVenta.find((it) => !(it.nuevo > 0));
    if (ventaInvalida) {
      setErrorForm(`Revisa el nuevo precio de venta de "${ventaInvalida.nombre}" (déjalo vacío para no cambiarlo)`);
      return;
    }

    setGuardando(true);
    try {
      const res = await fetch('/api/facturas-compra', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          numero: form.numero,
          proveedor_id: Number(form.proveedor_id),
          bodega_id: Number(form.bodega_id),
          fecha_creacion: form.fecha_creacion,
          fecha_vencimiento: form.fecha_vencimiento || null,
          retencion_porcentaje: Number(form.retencion_porcentaje),
          retencion_base: Number(form.retencion_base) || 0,
          notas: form.notas,
          items: items.map((it) => ({
            producto_id: it.producto_id,
            cantidad: Number(it.cantidad),
            precio: Number(it.precio),
            descuento_porcentaje: Number(it.descuento_porcentaje) || 0,
          })),
        }),
      });
      const data = await res.json();
      if (!data.ok) {
        setErrorForm(data.error || 'No se pudo guardar la factura de compra');
        return;
      }
      setMostrarForm(false);
      // Precio de venta de los productos a los que se les escribió uno
      // nuevo: se guarda en el POS y se actualiza en Alegra. La factura ya
      // quedó guardada: si algo falla aquí, solo se avisa.
      const ventasHechas = new Map();
      const avisosVenta = [];
      for (const it of cambiosVenta) {
        try {
          const rv = await fetch(`/api/productos/${it.producto_id}/precio-venta`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ precio_venta: it.nuevo }),
          });
          const dv = await rv.json();
          if (!dv.ok) {
            avisosVenta.push(`${it.referencia}: no se cambió el precio de venta (${dv.error}).`);
            continue;
          }
          ventasHechas.set(it.producto_id, it.nuevo);
          if (!dv.alegraOk) {
            avisosVenta.push(
              dv.alegra?.estado === 'no-esta'
                ? `${it.referencia}: el precio quedó en el POS, pero ese producto no está en Alegra (créalo desde Productos → Pendientes en Alegra).`
                : `${it.referencia}: el precio quedó en el POS pero NO en Alegra (${dv.alegra?.motivo || 'no respondió'}); cámbialo a mano en Alegra.`
            );
          }
        } catch {
          avisosVenta.push(`${it.referencia}: no se cambió el precio de venta (error de conexión).`);
        }
      }
      const textoVentas = cambiosVenta.length
        ? ` Precio de venta cambiado en ${ventasHechas.size} de ${cambiosVenta.length} producto(s)${avisosVenta.length ? '' : ', en el POS y en Alegra'}.${avisosVenta.length ? ` Ojo: ${avisosVenta.join(' ')}` : ''}`
        : '';
      // Excel de stickers (OpenLabel) de lo que llegó en esta factura: se
      // descarga solo, con el precio de venta actual de cada producto (el
      // nuevo, si se cambió aquí).
      try {
        const lineas = items.map((it) => {
          const p = productosTodos.find((x) => x.id === it.producto_id);
          return { referencia: it.referencia, nombre: it.nombre, cantidad: it.cantidad, precio_venta: ventasHechas.get(it.producto_id) ?? p?.precio_venta };
        });
        const nombre = `etiquetas_openlabel_compra_${form.numero ? String(form.numero).replace(/[^\w-]+/g, '_') : data.facturaId}.xlsx`;
        const r = await descargarExcelEtiquetas(lineas, nombre);
        setAvisoEtiquetas(
          (r.sinPrecio.length
            ? `Se descargó el Excel de stickers. Ojo: sin precio de venta (salen en $0): ${r.sinPrecio.join(', ')}.`
            : `Se descargó el Excel de stickers (${r.filas} etiquetas).`) + textoVentas
        );
      } catch {
        setAvisoEtiquetas(`La factura se guardó, pero no se pudo crear el Excel de stickers. Descárgalo con el botón 🏷️ de la factura.${textoVentas}`);
      }
      cargarFacturas();
      cargarProductos();
    } catch {
      setErrorForm('No se pudo guardar la factura de compra');
    } finally {
      setGuardando(false);
    }
  }

  // Excel de stickers de una factura ya guardada (botón 🏷️).
  async function etiquetasDeFactura(f) {
    setEtiquetasId(f.id);
    setAvisoEtiquetas('');
    try {
      const res = await fetch(`/api/facturas-compra/${f.id}`);
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || 'No se pudo cargar la factura');
      const lineas = (data.items || []).map((it) => {
        const p = productosTodos.find((x) => x.id === it.producto_id || x.referencia === it.referencia);
        return { referencia: it.referencia, nombre: it.nombre, cantidad: it.cantidad, precio_venta: p?.precio_venta };
      });
      const nombre = `etiquetas_openlabel_compra_${f.numero ? String(f.numero).replace(/[^\w-]+/g, '_') : f.id}.xlsx`;
      const r = await descargarExcelEtiquetas(lineas, nombre);
      if (!r.filas) setAvisoEtiquetas('Esa factura no tiene productos.');
      else if (r.sinPrecio.length) setAvisoEtiquetas(`Excel descargado. Ojo: sin precio de venta (salen en $0): ${r.sinPrecio.join(', ')}.`);
      else setAvisoEtiquetas(`Excel de stickers descargado (${r.filas} etiquetas).`);
    } catch (e) {
      setAvisoEtiquetas(`No se pudo crear el Excel: ${e.message}`);
    } finally {
      setEtiquetasId(null);
    }
  }

  // Facturas viejas con descuento: el costo de los productos quedó sin el
  // descuento (error corregido en oct 2026). Vista previa y corrección.
  const [correccion, setCorreccion] = useState(null); // { cargando, lineas, mensaje, error }

  async function verCorreccion(id) {
    setCorreccion({ cargando: true });
    try {
      const r = await fetch(`/api/facturas-compra/${id}/aplicar-descuento`);
      const d = await r.json();
      setCorreccion(d.ok ? { lineas: d.lineas } : { error: d.error || 'No se pudo calcular' });
    } catch {
      setCorreccion({ error: 'Error de conexión' });
    }
  }

  async function aplicarCorreccion(id) {
    setCorreccion((c) => ({ ...c, aplicando: true }));
    try {
      const r = await fetch(`/api/facturas-compra/${id}/aplicar-descuento`, { method: 'POST' });
      const d = await r.json();
      if (!d.ok) {
        setCorreccion((c) => ({ ...c, aplicando: false, error: d.error || 'No se pudo corregir' }));
        return;
      }
      setCorreccion({
        mensaje: `Listo: se corrigió el costo de ${d.corregidos} producto${d.corregidos === 1 ? '' : 's'}.${
          d.pendientes.length ? ` Corrige a mano en Productos: ${d.pendientes.map((x) => `${x.referencia} (${x.motivo})`).join('; ')}` : ''
        }`,
      });
      setDetalleFactura((df) => (df?.factura ? { ...df, factura: { ...df.factura, descuento_en_costo: 'true' } } : df));
      cargarProductos();
    } catch {
      setCorreccion((c) => ({ ...c, aplicando: false, error: 'Error de conexión' }));
    }
  }

  async function abrirDetalle(id) {
    setCorreccion(null);
    setCargandoDetalle(true);
    setDetalleFactura({ id });
    setEditandoRetencion(false);
    setEditandoFactura(false);
    setAvisoEdicion('');
    setErrorRetencion('');
    setErrorManifiesto('');
    try {
      const res = await fetch(`/api/facturas-compra/${id}`);
      const data = await res.json();
      // Se conserva el id: la respuesta trae { factura, items } pero no "id", y
      // sin él no funcionaban los manifiestos ni la retención del detalle.
      if (data.ok) setDetalleFactura({ ...data, id });
      else setDetalleFactura(null);
    } catch {
      setDetalleFactura(null);
    } finally {
      setCargandoDetalle(false);
    }
    cargarManifiestos(id);
  }

  async function cargarManifiestos(facturaId) {
    setCargandoManifiestos(true);
    try {
      const res = await fetch(`/api/facturas-compra/${facturaId}/manifiestos`);
      const data = await res.json();
      if (data.ok) setManifiestos(data.manifiestos);
    } finally {
      setCargandoManifiestos(false);
    }
  }

  // Sube UN archivo (PDF o foto) como manifiesto de esta factura.
  // Nov 2026: hasta 15 MB; los archivos grandes se suben por partes
  // (lib/manifiestoPartes.js).
  async function enviarManifiesto(archivo, nombre) {
    const estado = (n, total) => setEstadoManifiesto(`Subiendo ${nombre} · parte ${n} de ${total}…`);
    const manifiesto = await subirManifiesto(detalleFactura.id, archivo, nombre, estado);
    setManifiestos((actual) => [...actual, manifiesto]);
  }

  // Foto con la cámara: se achica y queda en "páginas por subir".
  async function onCamaraManifiesto(e) {
    const archivos = [...(e.target.files || [])];
    e.target.value = '';
    await agregarArchivosManifiesto(archivos);
  }

  // Elegir archivos (varios a la vez): los PDF se suben de una; las fotos
  // quedan en "páginas por subir" para unirlas en un PDF.
  async function onElegirManifiesto(e) {
    const archivos = [...(e.target.files || [])];
    e.target.value = '';
    await agregarArchivosManifiesto(archivos);
  }

  async function agregarArchivosManifiesto(archivos) {
    if (!archivos.length || !detalleFactura?.id) return;
    setErrorManifiesto('');
    setSubiendoManifiesto(true);
    try {
      for (let i = 0; i < archivos.length; i++) {
        const a = archivos[i];
        const esPdf = a.type === 'application/pdf' || /\.pdf$/i.test(a.name || '');
        if (esPdf) {
          setEstadoManifiesto(`Subiendo PDF ${a.name || ''}…`);
          await enviarManifiesto(a, a.name || 'manifiesto.pdf');
        } else {
          setEstadoManifiesto(`Preparando foto ${i + 1} de ${archivos.length}…`);
          const pagina = await achicarFoto(a, { documento: modoDocumentoManifiesto });
          setPaginasManifiesto((l) => [...l, pagina]);
        }
      }
    } catch (err) {
      setErrorManifiesto(err?.message || 'No se pudo subir el manifiesto');
    } finally {
      setEstadoManifiesto('');
      setSubiendoManifiesto(false);
    }
  }

  // Une las fotos en PDF(s) y las sube. Si todo junto pesa demasiado, se
  // parte en varios PDF (parte 1, parte 2...).
  async function guardarPaginasComoPdf() {
    if (!paginasManifiesto.length) return;
    setErrorManifiesto('');
    setSubiendoManifiesto(true);
    try {
      const base = `manifiesto-${detalleFactura.factura?.numero || detalleFactura.id}`.replace(/[^\w-]+/g, '_');
      let grupos = [paginasManifiesto];
      for (let intento = 0; intento < 6; intento++) {
        setEstadoManifiesto('Armando el PDF…');
        const blobs = [];
        let muyGrande = false;
        for (const g of grupos) {
          const blob = await fotosAPdf(g);
          if (!cabeEnUnaSubida(blob) && g.length > 1) {
            muyGrande = true;
            break;
          }
          blobs.push(blob);
        }
        if (muyGrande) {
          const tam = Math.ceil(grupos[0].length / 2);
          const nuevos = [];
          for (let i = 0; i < paginasManifiesto.length; i += tam) nuevos.push(paginasManifiesto.slice(i, i + tam));
          grupos = nuevos;
          continue;
        }
        for (let i = 0; i < blobs.length; i++) {
          setEstadoManifiesto(blobs.length > 1 ? `Subiendo parte ${i + 1} de ${blobs.length}…` : 'Subiendo PDF…');
          await enviarManifiesto(blobs[i], blobs.length > 1 ? `${base}-parte${i + 1}.pdf` : `${base}.pdf`);
        }
        setPaginasManifiesto([]);
        return;
      }
      throw new Error('Las fotos pesan demasiado. Súbelas por separado.');
    } catch (err) {
      setErrorManifiesto(err?.message || 'No se pudo subir el manifiesto');
    } finally {
      setEstadoManifiesto('');
      setSubiendoManifiesto(false);
    }
  }

  async function guardarPaginasSeparadas() {
    if (!paginasManifiesto.length) return;
    setErrorManifiesto('');
    setSubiendoManifiesto(true);
    try {
      const base = `manifiesto-${detalleFactura.factura?.numero || detalleFactura.id}`.replace(/[^\w-]+/g, '_');
      const pendientes = [...paginasManifiesto];
      for (let i = 0; i < pendientes.length; i++) {
        setEstadoManifiesto(`Subiendo foto ${i + 1} de ${pendientes.length}…`);
        await enviarManifiesto(dataUrlABlob(pendientes[i].dataUrl), `${base}-${i + 1}.jpg`);
        setPaginasManifiesto((l) => l.slice(1));
      }
    } catch (err) {
      setErrorManifiesto(err?.message || 'No se pudo subir el manifiesto');
    } finally {
      setEstadoManifiesto('');
      setSubiendoManifiesto(false);
    }
  }

  async function eliminarManifiesto(manifiestoId) {
    if (!detalleFactura?.id) return;
    if (!confirm('¿Eliminar este manifiesto?')) return;
    await fetch(`/api/facturas-compra/${detalleFactura.id}/manifiestos/${manifiestoId}`, { method: 'DELETE' });
    setManifiestos((actual) => actual.filter((m) => m.id !== manifiestoId));
  }

  function cerrarDetalle() {
    if (paginasManifiesto.length && !window.confirm('Hay fotos del manifiesto sin guardar. ¿Cerrar de todas formas?')) return;
    if (editandoFactura && !window.confirm('Estás editando la factura y no has guardado. ¿Cerrar de todas formas?')) return;
    setEditandoFactura(false);
    setAvisoEdicion('');
    setPaginasManifiesto([]);
    setDetalleFactura(null);
    setEditandoRetencion(false);
    setManifiestos([]);
  }

  // Abre el formulario de "Agregar/editar retención" (como en Alegra:
  // "Más acciones" → "Agregar retenciones"), con los valores actuales de la
  // factura ya puestos, o en ceros si todavía no tenía retención.
  function abrirEditarRetencion() {
    const f = detalleFactura?.factura;
    const pctGuardado = Number(f?.retencion_porcentaje) || 0;
    // Tarifa vieja (0,41 % / 1,1 %) → la correcta, con el valor recalculado.
    const pct = TARIFAS_VIEJAS[pctGuardado] ?? pctGuardado;
    const base = Number(f?.retencion_base ?? f?.subtotal) || 0;
    setRetForm({
      retencion_porcentaje: pct,
      retencion_base: base,
      retencion_valor: pct !== pctGuardado ? Math.round(base * (pct / 100)) : Number(f?.retencion_valor) || 0,
    });
    setErrorRetencion('');
    setEditandoRetencion(true);
  }

  // Al cambiar la tarifa o la base, se sugiere el Valor recalculado
  // (base × tarifa), pero se puede seguir editando el Valor a mano después.
  function actualizarRetForm(campo, valor) {
    setRetForm((actual) => {
      const siguiente = { ...actual, [campo]: valor };
      if (campo === 'retencion_porcentaje' || campo === 'retencion_base') {
        const base = Number(campo === 'retencion_base' ? valor : actual.retencion_base) || 0;
        const pct = Number(campo === 'retencion_porcentaje' ? valor : actual.retencion_porcentaje) || 0;
        siguiente.retencion_valor = Math.round(base * (pct / 100));
      }
      return siguiente;
    });
  }

  async function guardarRetencion() {
    if (!detalleFactura?.factura) return;
    setErrorRetencion('');
    setGuardandoRetencion(true);
    try {
      const res = await fetch(`/api/facturas-compra/${detalleFactura.id}/retencion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(retForm),
      });
      const data = await res.json();
      if (!data.ok) {
        setErrorRetencion(data.error || 'No se pudo guardar la retención');
        return;
      }
      setEditandoRetencion(false);
      await abrirDetalle(detalleFactura.id);
      cargarFacturas();
    } catch {
      setErrorRetencion('No se pudo guardar la retención');
    } finally {
      setGuardandoRetencion(false);
    }
  }

  async function marcarPagada(id) {
    setPagandoId(id);
    try {
      const res = await fetch(`/api/facturas-compra/${id}/pagar`, { method: 'POST' });
      const data = await res.json();
      if (data.ok) cargarFacturas();
    } finally {
      setPagandoId(null);
    }
  }

  function moneda(n) {
    return Number(n || 0).toLocaleString('es-CO', { maximumFractionDigits: 0 });
  }
  function fecha(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('es-CO');
  }

  return (
    <Shell title="Facturas de compra">
      <div style={styles.header}>
        <h2 style={{ margin: 0 }}>Facturas de compra</h2>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {/* Borrador preparado por Claude desde la foto de la factura (oct 2026). */}
          {/* Oct 2026: las facturas se hacen con el ASISTENTE por pasos
              (/gastos/facturas-compra/importar): borrador de Claude o manual.
              El formulario de antes queda como "formulario rápido". */}
          <button type="button" onClick={abrirForm} style={{ ...styles.btnMiniLink, alignSelf: 'center' }} title="El formulario de antes, en una sola ventana">
            Formulario rápido
          </button>
          <a href="/gastos/facturas-compra/importar" style={{ ...styles.btnSecundario, marginLeft: 0, textDecoration: 'none', color: 'inherit' }}>
            📥 Importar borrador
          </a>
          <a href="/gastos/facturas-compra/importar?manual=1" style={{ ...styles.btnPrimario, textDecoration: 'none' }}>
            + Nueva factura de compra
          </a>
        </div>
      </div>

      {avisoEtiquetas ? (
        <div style={{ background: '#ecfdf3', border: '1px solid #abefc6', color: '#067647', padding: '10px 12px', borderRadius: '8px', margin: '0 0 12px', fontSize: '14px', display: 'flex', justifyContent: 'space-between', gap: '10px' }}>
          <span>🏷️ {avisoEtiquetas}</span>
          <button type="button" onClick={() => setAvisoEtiquetas('')} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'inherit' }}>✕</button>
        </div>
      ) : null}

      {cargando ? (
        <p>Cargando...</p>
      ) : error ? (
        <p style={{ color: 'var(--danger)' }}>{error}</p>
      ) : (
        <div className="pos-tabla-scroll" style={styles.tableCard}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                <th style={styles.th}>Número</th>
                <th style={styles.th}>Proveedor</th>
                <th style={styles.th}>Creación</th>
                <th style={styles.th}>Vencimiento</th>
                <th style={styles.th}>Total</th>
                <th style={styles.th}>Retención</th>
                <th style={styles.th}>Por pagar</th>
                <th style={styles.th}>Estado</th>
                <th style={styles.th}></th>
              </tr>
            </thead>
            <tbody>
              {facturas.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ ...styles.td, color: 'var(--text-secondary)' }}>
                    Todavía no has registrado ninguna factura de compra.
                  </td>
                </tr>
              )}
              {facturas.map((f) => (
                <tr key={f.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <td style={styles.td}>
                    <span onClick={() => abrirDetalle(f.id)} style={styles.clicable}>{f.numero || `FC-${f.id}`}</span>
                  </td>
                  <td style={styles.td}>{f.proveedor_nombre}</td>
                  <td style={styles.td}>{fecha(f.fecha_creacion)}</td>
                  <td style={styles.td}>{fecha(f.fecha_vencimiento)}</td>
                  <td style={styles.td}>${moneda(f.total)}</td>
                  <td style={styles.td}>
                    {Number(f.retencion_porcentaje) > 0 ? `${f.retencion_porcentaje}% (-$${moneda(f.retencion_valor)})` : '—'}
                  </td>
                  <td style={styles.td}>${moneda(f.por_pagar)}</td>
                  <td style={styles.td}>
                    <span style={f.estado_pago === 'pagada' ? styles.chipPagada : styles.chipPendiente}>
                      {f.estado_pago === 'pagada' ? 'Pagada' : 'Pendiente'}
                    </span>
                  </td>
                  <td style={styles.td}>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                      {f.estado_pago === 'pendiente' && (
                        <button onClick={() => marcarPagada(f.id)} disabled={pagandoId === f.id} style={styles.btnSecundario}>
                          {pagandoId === f.id ? 'Marcando...' : 'Marcar pagada'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => etiquetasDeFactura(f)}
                        disabled={etiquetasId === f.id}
                        title="Descargar el Excel de stickers (OpenLabel)"
                        style={{ ...styles.btnSecundario, marginLeft: 0 }}
                      >
                        {etiquetasId === f.id ? '…' : '🏷️'}
                      </button>
                      <a
                        href={`/gastos/facturas-compra/${f.id}/imprimir`}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Imprimir factura"
                        style={{ ...styles.btnSecundario, marginLeft: 0, textDecoration: 'none', color: 'inherit' }}
                      >
                        🖨️
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mostrarForm && (
        <div style={styles.overlay} onMouseDown={cerrarForm}>
          <div style={{ ...styles.formCard, ...styles.formModal }} onMouseDown={(e) => e.stopPropagation()}>
            <div style={styles.header}>
              <h3 style={{ margin: 0 }}>Nueva factura de compra</h3>
              <button onClick={cerrarForm} style={styles.btnCerrarModal}>✕</button>
            </div>

            <div className="pos-grid2" style={styles.grid2}>
              <div>
                <label style={styles.etiquetaChica}>Bodega que recibe *</label>
                <select
                  value={form.bodega_id}
                  onChange={(e) => setForm({ ...form, bodega_id: e.target.value })}
                  style={styles.select}
                >
                  <option value="">Selecciona...</option>
                  {bodegas.map((b) => (
                    <option key={b.id} value={b.id}>{b.nombre}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={styles.etiquetaChica}>No. de factura (opcional)</label>
                <input
                  value={form.numero}
                  onChange={(e) => setForm({ ...form, numero: e.target.value })}
                  placeholder="Ej: FE-1234"
                  style={styles.select}
                />
              </div>
            </div>

            <div style={{ marginTop: '12px' }}>
              <label style={styles.etiquetaChica}>Proveedor *</label>
              {!mostrarNuevoProveedor ? (
                form.proveedor_id ? (
                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ ...styles.select, flex: 1, background: 'var(--bg)' }}>
                      {proveedores.find((p) => String(p.id) === String(form.proveedor_id))?.nombre || 'Proveedor seleccionado'}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setForm({ ...form, proveedor_id: '' });
                        setBuscarProveedor('');
                      }}
                      style={styles.btnMiniLink}
                    >
                      Cambiar
                    </button>
                  </div>
                ) : (
                  <div style={{ position: 'relative' }}>
                    <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <input
                        value={buscarProveedor}
                        onChange={(e) => setBuscarProveedor(e.target.value)}
                        placeholder="Escribe para buscar el proveedor..."
                        autoComplete="off"
                        style={{ ...styles.select, flex: 1 }}
                      />
                      <button type="button" onClick={() => setMostrarNuevoProveedor(true)} style={styles.btnMiniLink}>
                        + Nuevo proveedor
                      </button>
                    </div>
                    {resultadosProveedores.length > 0 && (
                      <div style={styles.dropdownBusqueda}>
                        {resultadosProveedores.map((p) => (
                          <div
                            key={p.id}
                            style={styles.opcionBusqueda}
                            onClick={() => {
                              setForm({ ...form, proveedor_id: String(p.id) });
                              setBuscarProveedor('');
                            }}
                          >
                            <span style={{ fontWeight: 600 }}>{p.nombre}</span>
                            {p.identificacion && (
                              <span style={{ color: 'var(--text-secondary)', fontSize: '12px', marginLeft: '8px' }}>
                                {p.identificacion}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              ) : (
                <div style={styles.cajaNuevoProveedor}>
                  <input
                    value={nuevoProveedor.nombre}
                    onChange={(e) => setNuevoProveedor({ ...nuevoProveedor, nombre: e.target.value })}
                    placeholder="Nombre del proveedor *"
                    style={{ ...styles.select, width: '100%', marginBottom: '8px' }}
                  />
                  <div className="pos-grid2" style={styles.grid2}>
                    <input
                      value={nuevoProveedor.identificacion}
                      onChange={(e) => setNuevoProveedor({ ...nuevoProveedor, identificacion: e.target.value })}
                      placeholder="Identificación (NIT/CC)"
                      style={styles.select}
                    />
                    <input
                      value={nuevoProveedor.telefono}
                      onChange={(e) => setNuevoProveedor({ ...nuevoProveedor, telefono: e.target.value })}
                      placeholder="Teléfono"
                      style={styles.select}
                    />
                  </div>
                  <div style={{ marginTop: '8px' }}>
                    <button type="button" onClick={crearProveedor} disabled={guardandoProveedor} style={styles.btnPrimario}>
                      {guardandoProveedor ? 'Creando...' : 'Crear proveedor'}
                    </button>
                    <button type="button" onClick={() => setMostrarNuevoProveedor(false)} style={styles.btnSecundario}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="pos-grid2" style={{ ...styles.grid2, marginTop: '12px' }}>
              <div>
                <label style={styles.etiquetaChica}>Creación *</label>
                <input
                  type="date"
                  value={form.fecha_creacion}
                  onChange={(e) => setForm({ ...form, fecha_creacion: e.target.value })}
                  style={styles.select}
                />
              </div>
              <div>
                <label style={styles.etiquetaChica}>Vencimiento (opcional)</label>
                <input
                  type="date"
                  value={form.fecha_vencimiento}
                  onChange={(e) => setForm({ ...form, fecha_vencimiento: e.target.value })}
                  style={styles.select}
                />
              </div>
            </div>

            {items.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)', marginTop: '12px' }}>Todavía no has agregado productos.</p>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '12px' }}>
                <thead>
                  <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                    <th style={styles.th}>Producto</th>
                    <th style={styles.th}>Precio</th>
                    <th style={styles.th}>Desc %</th>
                    <th style={styles.th}>Cantidad</th>
                    <th style={styles.th}>Subtotal</th>
                    <th style={styles.th} title="Escribe un precio solo si lo quieres cambiar: queda en el POS y en Alegra">Precio de venta</th>
                    <th style={styles.th}></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => {
                    const sub = (Number(it.precio) || 0) * (Number(it.cantidad) || 0) * (1 - (Number(it.descuento_porcentaje) || 0) / 100);
                    return (
                      <tr key={it.producto_id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={styles.td}>
                          <div style={{ fontWeight: 600 }}>{it.nombre}</div>
                          <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{it.referencia}</div>
                        </td>
                        <td style={styles.td}>
                          <input
                            type="number"
                            min="0"
                            value={it.precio}
                            onChange={(e) => actualizarItem(it.producto_id, 'precio', e.target.value)}
                            style={styles.inputCantidad}
                          />
                        </td>
                        <td style={styles.td}>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            value={it.descuento_porcentaje}
                            onChange={(e) => actualizarItem(it.producto_id, 'descuento_porcentaje', e.target.value)}
                            style={styles.inputCantidad}
                          />
                        </td>
                        <td style={styles.td}>
                          <input
                            type="number"
                            min="1"
                            value={it.cantidad}
                            onChange={(e) => actualizarItem(it.producto_id, 'cantidad', e.target.value)}
                            style={styles.inputCantidad}
                          />
                        </td>
                        <td style={styles.td}>${moneda(sub)}</td>
                        <td style={styles.td}>
                          <input
                            type="number"
                            min="0"
                            value={it.venta_nueva ?? ''}
                            placeholder={it.venta_hoy > 0 ? String(it.venta_hoy) : ''}
                            onChange={(e) => actualizarItem(it.producto_id, 'venta_nueva', e.target.value)}
                            style={{ ...styles.inputCantidad, width: '110px' }}
                            aria-label={`Nuevo precio de venta de ${it.nombre}`}
                          />
                          <div style={{ fontSize: '11px', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {String(it.venta_nueva ?? '').trim() !== '' && Math.round(Number(it.venta_nueva)) !== it.venta_hoy
                              ? `Hoy $${moneda(it.venta_hoy)} → cambia`
                              : `Hoy $${moneda(it.venta_hoy)}`}
                          </div>
                        </td>
                        <td style={styles.td}>
                          <button onClick={() => quitarItem(it.producto_id)} style={styles.btnQuitar}>Quitar</button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {/* Oct 2026: el buscador va DEBAJO del último producto agregado. */}
            <div style={{ position: 'relative', marginTop: '12px' }}>
              <label style={styles.etiquetaChica}>Agregar producto</label>
              <input
                value={buscarTexto}
                onChange={(e) => setBuscarTexto(e.target.value)}
                placeholder="Buscar por nombre o referencia..."
                style={{ ...styles.select, width: '100%' }}
              />
              {buscarTexto.trim() && (
                <div style={styles.dropdownBusqueda}>
                  {resultadosBusqueda.map((p) => (
                    <div key={p.id} style={styles.opcionBusqueda} onClick={() => agregarItem(p)}>
                      <span style={{ fontWeight: 600 }}>{p.nombre}</span>
                      <span style={{ color: 'var(--text-secondary)', fontSize: '12px', marginLeft: '8px' }}>{p.referencia}</span>
                    </div>
                  ))}
                  <div
                    style={{ ...styles.opcionBusqueda, color: 'var(--teal-dark)', fontWeight: 600 }}
                    onClick={() => {
                      setAvisoProductoNuevo('');
                      setProductoNuevo({ nombre: buscarTexto.trim() });
                    }}
                  >
                    ＋ Crear producto nuevo{resultadosBusqueda.length ? '' : ` "${buscarTexto.trim()}"`}
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setAvisoProductoNuevo('');
                  setProductoNuevo({ nombre: '' });
                }}
                style={{ ...styles.btnMiniLink, marginTop: '6px', padding: 0 }}
              >
                ＋ Crear producto nuevo y agregarlo
              </button>
              {avisoProductoNuevo ? <p style={{ fontSize: '13px', color: '#b54708', margin: '6px 0 0' }}>{avisoProductoNuevo}</p> : null}
            </div>

            {productoNuevo ? (
              <ModalProductoNuevo
                prefill={productoNuevo.nombre ? { nombre: productoNuevo.nombre } : null}
                onCerrar={() => setProductoNuevo(null)}
                onCreado={(p, aviso) => {
                  setProductoNuevo(null);
                  setBuscarTexto('');
                  setProductosTodos((actual) => [{ ...p, stock: 0 }, ...actual.filter((x) => x.id !== p.id)]);
                  if (p.es_inventariable === false) {
                    setAvisoProductoNuevo(`Se creó "${p.nombre}", pero es un servicio: no se puede agregar a una factura de compra.`);
                    return;
                  }
                  agregarItem(p);
                  setAvisoProductoNuevo(aviso ? `Producto creado y agregado. ${aviso}` : '');
                  cargarProductos();
                }}
              />
            ) : null}

            <div style={styles.resumenFactura}>
              <div style={styles.filaResumen}><span>Subtotal</span><span>${moneda(subtotal)}</span></div>
              <div style={styles.filaResumen}>
                <span>Retención (ReteICA)</span>
                <select
                  value={form.retencion_porcentaje}
                  onChange={(e) => {
                    const valor = e.target.value;
                    setForm({ ...form, retencion_porcentaje: valor, retencion_base: Number(valor) === 0 ? '' : form.retencion_base });
                  }}
                  style={styles.selectChico}
                >
                  <option value={0}>Sin retención</option>
                  {TARIFAS_RETEICA.map((t) => (
                    <option key={t.valor} value={t.valor}>{t.texto}</option>
                  ))}
                </select>
              </div>
              {Number(form.retencion_porcentaje) > 0 && (
                <>
                  <div style={styles.filaResumen}>
                    <span>Base de la retención</span>
                    <input
                      type="number"
                      min="0"
                      value={form.retencion_base}
                      onChange={(e) => setForm({ ...form, retencion_base: e.target.value })}
                      placeholder="0"
                      style={{ ...styles.selectChico, width: '140px' }}
                    />
                  </div>
                  <div style={styles.filaResumen}><span></span><span>-${moneda(retencionValor)}</span></div>
                </>
              )}
              <div style={{ ...styles.filaResumen, fontWeight: 700 }}><span>Total</span><span>${moneda(totalFactura)}</span></div>
              <div style={{ ...styles.filaResumen, fontWeight: 700, color: 'var(--teal-dark)' }}>
                <span>Por pagar al proveedor</span><span>${moneda(porPagar)}</span>
              </div>
            </div>

            <div style={{ marginTop: '12px' }}>
              <label style={styles.etiquetaChica}>Notas (opcional)</label>
              <textarea
                value={form.notas}
                onChange={(e) => setForm({ ...form, notas: e.target.value })}
                rows={2}
                style={{ ...styles.select, width: '100%', resize: 'vertical' }}
              />
            </div>

            {errorForm && <p style={{ color: 'var(--danger)' }}>{errorForm}</p>}

            <div style={{ marginTop: '14px' }}>
              <button onClick={guardarFactura} disabled={guardando} style={styles.btnPrimario}>
                {guardando ? 'Guardando...' : 'Guardar'}
              </button>
              <button onClick={cerrarForm} style={styles.btnSecundario}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {detalleFactura && (
        <div style={styles.overlay} onMouseDown={cerrarDetalle}>
          <div style={styles.modalDetalle} onMouseDown={(e) => e.stopPropagation()}>
            <div style={styles.header}>
              <h3 style={{ margin: 0 }}>{editandoFactura ? 'Editar ' : ''}{detalleFactura.factura?.numero || `FC-${detalleFactura.id}`}</h3>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                {detalleFactura.factura && !editandoFactura && !cargandoDetalle ? (
                  <button
                    type="button"
                    onClick={() => { setEditandoFactura(true); setEditandoRetencion(false); setAvisoEdicion(''); }}
                    style={{ ...styles.btnSecundario, marginLeft: 0 }}
                  >
                    ✏️ Editar
                  </button>
                ) : null}
                <a
                  href={`/gastos/facturas-compra/${detalleFactura.id}/imprimir`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ ...styles.btnSecundario, marginLeft: 0, textDecoration: 'none', color: 'inherit' }}
                >
                  🖨️ Imprimir
                </a>
                <button onClick={cerrarDetalle} style={styles.btnCerrarModal}>✕</button>
              </div>
            </div>
            {cargandoDetalle ? (
              <p>Cargando...</p>
            ) : !detalleFactura.factura ? (
              <p style={{ color: 'var(--danger)' }}>No se pudo cargar el detalle.</p>
            ) : editandoFactura ? (
              <EditarFacturaCompra
                detalle={detalleFactura}
                productosTodos={productosTodos}
                proveedores={proveedores}
                bodegas={bodegas}
                onCancelar={() => setEditandoFactura(false)}
                onGuardado={async (vista) => {
                  setEditandoFactura(false);
                  const conAviso = (vista?.resumen || []).filter((r) => r.aviso);
                  await abrirDetalle(detalleFactura.id);
                  setAvisoEdicion(
                    `✅ Factura actualizada.${conAviso.length ? ` Revisa a mano el costo de: ${conAviso.map((r) => r.referencia || r.nombre).join(', ')}.` : ''}`
                  );
                  cargarFacturas();
                  cargarProductos();
                }}
              />
            ) : (
              <>
                {avisoEdicion ? (
                  <div style={{ marginBottom: '10px', padding: '10px', borderRadius: '8px', background: 'var(--teal-light)', color: 'var(--teal-dark)', fontSize: '13px' }}>
                    {avisoEdicion}
                  </div>
                ) : null}
                <div style={styles.filaDetalle}><span>Proveedor</span><strong>{detalleFactura.factura.proveedor_nombre}</strong></div>
                <div style={styles.filaDetalle}><span>Bodega</span><strong>{detalleFactura.factura.bodega_nombre}</strong></div>
                <div style={styles.filaDetalle}><span>Creación</span><strong>{fecha(detalleFactura.factura.fecha_creacion)}</strong></div>
                <div style={styles.filaDetalle}><span>Vencimiento</span><strong>{fecha(detalleFactura.factura.fecha_vencimiento)}</strong></div>

                {(() => {
                  // Oct 2026: también se ve el descuento de cada línea (antes solo
                  // salía el precio sin descuento y parecía que no se había aplicado).
                  const conDescuento = (detalleFactura.items || []).some((it) => Number(it.descuento_porcentaje) > 0);
                  return (
                    <>
                      <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '12px' }}>
                        <thead>
                          <tr style={{ textAlign: 'left', borderBottom: '1px solid var(--border)' }}>
                            <th style={styles.th}>Producto</th>
                            <th style={styles.th}>Cant.</th>
                            <th style={styles.th}>Precio</th>
                            {conDescuento ? <th style={styles.th}>Desc.</th> : null}
                            <th style={{ ...styles.th, textAlign: 'right' }}>Subtotal</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detalleFactura.items?.map((it, idx) => {
                            const d = Number(it.descuento_porcentaje) || 0;
                            const neto = Number(it.precio_unitario) * (1 - d / 100);
                            return (
                              <tr key={idx} style={{ borderBottom: '1px solid var(--border)' }}>
                                <td style={styles.td}>{it.nombre}<div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{it.referencia}</div></td>
                                <td style={styles.td}>{it.cantidad}</td>
                                <td style={styles.td}>
                                  ${moneda(it.precio_unitario)}
                                  {d > 0 ? <div style={{ fontSize: '12px', color: 'var(--teal-dark)' }}>${moneda(neto)} con desc.</div> : null}
                                </td>
                                {conDescuento ? <td style={styles.td}>{d > 0 ? `${Number(d.toFixed(2))}%` : '—'}</td> : null}
                                <td style={{ ...styles.td, textAlign: 'right' }}>${moneda(neto * Number(it.cantidad))}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {conDescuento && (detalleFactura.factura.descuento_en_costo !== 'true' || correccion?.mensaje) ? (
                        <div style={{ marginTop: '10px', padding: '10px', borderRadius: '8px', border: '1px solid #fedf89', background: '#fffaeb', fontSize: '13px', color: '#93370d' }}>
                          {correccion?.mensaje ? (
                            correccion.mensaje
                          ) : (
                            <>
                              <strong>Esta factura tiene descuentos que no quedaron en el costo de los productos</strong> (error ya corregido para
                              las facturas nuevas).
                              {!correccion ? (
                                <div style={{ marginTop: '6px' }}>
                                  <button type="button" onClick={() => verCorreccion(detalleFactura.id)} style={styles.btnMiniLink}>
                                    Ver cómo quedaría el costo →
                                  </button>
                                </div>
                              ) : correccion.cargando ? (
                                <div style={{ marginTop: '6px' }}>Calculando…</div>
                              ) : correccion.error ? (
                                <div style={{ marginTop: '6px', color: 'var(--danger)' }}>{correccion.error}</div>
                              ) : (
                                <div style={{ marginTop: '8px' }}>
                                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                                    <thead>
                                      <tr style={{ textAlign: 'left' }}>
                                        <th>Producto</th>
                                        <th style={{ textAlign: 'right' }}>Costo hoy</th>
                                        <th style={{ textAlign: 'right' }}>Quedaría</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {correccion.lineas.map((l) => (
                                        <tr key={l.mov_id}>
                                          <td>
                                            {l.referencia} · {l.nombre}
                                            {!l.aplicable ? <div style={{ color: 'var(--danger)' }}>{l.motivo}</div> : null}
                                            {l.aplicable && l.ventas_despues ? <div>También corrige el costo de {l.ventas_despues} venta(s) hechas después.</div> : null}
                                          </td>
                                          <td style={{ textAlign: 'right' }}>${moneda(l.costo_actual)}</td>
                                          <td style={{ textAlign: 'right', fontWeight: 700 }}>{l.aplicable ? `$${moneda(l.costo_nuevo)}` : '—'}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  <button
                                    type="button"
                                    onClick={() => aplicarCorreccion(detalleFactura.id)}
                                    disabled={correccion.aplicando || !correccion.lineas.some((l) => l.aplicable)}
                                    style={{ ...styles.btnPrimario, marginTop: '8px', fontSize: '13px', padding: '7px 12px' }}
                                  >
                                    {correccion.aplicando ? 'Corrigiendo…' : 'Aplicar el descuento al costo'}
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      ) : null}
                    </>
                  );
                })()}

                <div style={{ ...styles.resumenFactura, marginTop: '12px' }}>
                  <div style={styles.filaResumen}><span>Subtotal</span><span>${moneda(detalleFactura.factura.subtotal)}</span></div>
                  <div style={styles.filaResumen}>
                    <span>Retención {Number(detalleFactura.factura.retencion_porcentaje) > 0 ? `(${detalleFactura.factura.retencion_porcentaje}% sobre $${moneda(detalleFactura.factura.retencion_base)})` : ''}</span>
                    <span>-${moneda(detalleFactura.factura.retencion_valor)}</span>
                  </div>
                  <div style={{ ...styles.filaResumen, fontWeight: 700 }}><span>Total</span><span>${moneda(detalleFactura.factura.total)}</span></div>
                  <div style={{ ...styles.filaResumen, fontWeight: 700, color: 'var(--teal-dark)' }}>
                    <span>Por pagar</span><span>${moneda(detalleFactura.factura.por_pagar)}</span>
                  </div>
                </div>

                {detalleFactura.factura.estado_pago === 'pagada' ? (
                  <p style={{ marginTop: '8px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                    Esta factura ya está pagada, por eso no se puede editar la retención.
                  </p>
                ) : !editandoRetencion ? (
                  <button type="button" onClick={abrirEditarRetencion} style={styles.btnMiniLink}>
                    {Number(detalleFactura.factura.retencion_porcentaje) > 0 ? 'Editar retención' : '+ Agregar retención'}
                  </button>
                ) : (
                  <div style={styles.cajaNuevoProveedor}>
                    <label style={styles.etiquetaChica}>Retención</label>
                    <select
                      value={retForm.retencion_porcentaje}
                      onChange={(e) => actualizarRetForm('retencion_porcentaje', Number(e.target.value))}
                      style={{ ...styles.select, width: '100%', marginBottom: '8px' }}
                    >
                      <option value={0}>Sin retención</option>
                      {TARIFAS_RETEICA.map((t) => (
                        <option key={t.valor} value={t.valor}>ReteICA {t.texto}</option>
                      ))}
                    </select>
                    <div className="pos-grid2" style={styles.grid2}>
                      <div>
                        <label style={styles.etiquetaChica}>Base</label>
                        <input
                          type="number"
                          min="0"
                          value={retForm.retencion_base}
                          onChange={(e) => actualizarRetForm('retencion_base', Number(e.target.value))}
                          style={{ ...styles.select, width: '100%' }}
                        />
                      </div>
                      <div>
                        <label style={styles.etiquetaChica}>Valor</label>
                        <input
                          type="number"
                          min="0"
                          value={retForm.retencion_valor}
                          onChange={(e) => actualizarRetForm('retencion_valor', Number(e.target.value))}
                          style={{ ...styles.select, width: '100%' }}
                        />
                      </div>
                    </div>
                    {errorRetencion && <p style={{ color: 'var(--danger)', fontSize: '13px' }}>{errorRetencion}</p>}
                    <div style={{ marginTop: '8px' }}>
                      <button type="button" onClick={guardarRetencion} disabled={guardandoRetencion} style={styles.btnPrimario}>
                        {guardandoRetencion ? 'Guardando...' : 'Guardar retención'}
                      </button>
                      <button type="button" onClick={() => setEditandoRetencion(false)} style={styles.btnSecundario}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}

                {detalleFactura.factura.notas && (
                  <p style={{ marginTop: '10px', fontSize: '13px', color: 'var(--text-secondary)' }}>{detalleFactura.factura.notas}</p>
                )}

                <div style={{ marginTop: '16px', borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
                  <label style={styles.etiquetaChica}>Manifiestos de importación</label>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '2px 0 8px' }}>
                    El documento de aduana que vino con esta factura (PDF o foto, hasta {MAXIMO_MB} MB) — guárdalo acá para encontrarlo
                    rápido si te lo piden después.
                  </p>
                  {cargandoManifiestos ? (
                    <p style={{ fontSize: '13px' }}>Cargando...</p>
                  ) : (
                    <>
                      {manifiestos.length === 0 && (
                        <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Todavía no hay ningún manifiesto adjunto.</p>
                      )}
                      {manifiestos.map((m) => (
                        <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '6px 0' }}>
                          <a
                            href={`/api/manifiestos/${m.archivo_key}`}
                            onClick={(e) => {
                              e.preventDefault();
                              abrirManifiesto(m.archivo_key, m.nombre_original);
                            }}
                            style={{ flex: 1, fontSize: '13px' }}
                          >
                            📄 {m.nombre_original || m.archivo_key}
                            {Number(m.tamano_bytes) > 0 ? (
                              <span style={{ color: 'var(--text-secondary)' }}> · {(Number(m.tamano_bytes) / 1024 / 1024).toLocaleString('es-CO', { maximumFractionDigits: 1 })} MB</span>
                            ) : null}
                          </a>
                          <button type="button" onClick={() => eliminarManifiesto(m.id)} style={{ ...styles.btnMiniLink, color: 'var(--danger)' }}>
                            Eliminar
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                  {/* Fotos tomadas, antes de subir: varias hojas → un solo PDF. */}
                  {paginasManifiesto.length > 0 && (
                    <div style={{ marginTop: '10px', padding: '10px', border: '1px dashed var(--teal)', borderRadius: '8px' }}>
                      <div style={{ fontSize: '13px', fontWeight: 600, marginBottom: '8px' }}>
                        Páginas por subir ({paginasManifiesto.length})
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        {paginasManifiesto.map((pg, i) => (
                          <div key={i} style={{ position: 'relative' }}>
                            <img src={pg.dataUrl} alt={`Página ${i + 1}`} style={{ width: 64, height: 84, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />
                            <span style={{ position: 'absolute', left: 4, bottom: 4, background: 'rgba(0,0,0,.6)', color: '#fff', fontSize: 11, borderRadius: 4, padding: '0 4px' }}>{i + 1}</span>
                            <button
                              type="button"
                              onClick={() => setPaginasManifiesto((l) => l.filter((_, j) => j !== i))}
                              disabled={subiendoManifiesto}
                              aria-label={`Quitar página ${i + 1}`}
                              style={{ position: 'absolute', top: -6, right: -6, width: 22, height: 22, borderRadius: '50%', border: 'none', background: 'var(--danger, #c0392b)', color: '#fff', cursor: 'pointer', fontSize: 12 }}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px', alignItems: 'center' }}>
                        <button type="button" onClick={guardarPaginasComoPdf} disabled={subiendoManifiesto} style={{ ...styles.btnPrimario, marginLeft: 0 }}>
                          ⬆️ Guardar {paginasManifiesto.length === 1 ? 'como PDF' : `las ${paginasManifiesto.length} como un solo PDF`}
                        </button>
                        {paginasManifiesto.length > 1 && (
                          <button type="button" onClick={guardarPaginasSeparadas} disabled={subiendoManifiesto} style={{ ...styles.btnMiniLink }}>
                            o subirlas como fotos separadas
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '8px' }}>
                    <button
                      type="button"
                      onClick={() => camaraManifiestoRef.current?.click()}
                      disabled={subiendoManifiesto}
                      style={{ ...styles.btnSecundario, marginLeft: 0 }}
                    >
                      📷 {paginasManifiesto.length ? 'Tomar otra foto' : 'Tomar foto'}
                    </button>
                    <button
                      type="button"
                      onClick={() => archivosManifiestoRef.current?.click()}
                      disabled={subiendoManifiesto}
                      style={{ ...styles.btnSecundario, marginLeft: 0 }}
                    >
                      📎 Elegir fotos o PDF
                    </button>
                    <input ref={camaraManifiestoRef} type="file" accept="image/*" capture="environment" onChange={onCamaraManifiesto} style={{ display: 'none' }} />
                    <input ref={archivosManifiestoRef} type="file" accept="application/pdf,image/*" multiple onChange={onElegirManifiesto} style={{ display: 'none' }} />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', marginTop: '8px', cursor: 'pointer' }}>
                    <input type="checkbox" checked={modoDocumentoManifiesto} onChange={(e) => setModoDocumentoManifiesto(e.target.checked)} />
                    Modo documento (blanco y negro, letra más nítida)
                  </label>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '6px 0 0' }}>
                    Si el manifiesto tiene varias hojas, toma una foto por hoja y al final toca &quot;Guardar como un solo PDF&quot;.
                    Para que se lea bien: buena luz, la hoja derecha y que ocupe toda la foto.
                  </p>
                  {estadoManifiesto && <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: '6px 0 0' }}>{estadoManifiesto}</p>}
                  {errorManifiesto && <p style={{ color: 'var(--danger)', fontSize: '13px' }}>{errorManifiesto}</p>}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Shell>
  );
}

const styles = {
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
  tableCard: { background: '#fff', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '8px 16px' },
  th: { padding: '10px 8px', fontSize: '13px', color: 'var(--text-secondary)' },
  td: { padding: '10px 8px', fontSize: '14px' },
  btnPrimario: { padding: '9px 16px', borderRadius: '8px', border: 'none', background: 'var(--teal)', color: '#fff', cursor: 'pointer', fontWeight: 600 },
  btnSecundario: { padding: '9px 16px', borderRadius: '8px', border: '1px solid var(--border)', background: '#fff', marginLeft: '8px', cursor: 'pointer' },
  btnQuitar: { padding: '6px 10px', borderRadius: '6px', border: '1px solid var(--border)', background: '#fff', cursor: 'pointer', fontSize: '12px', color: 'var(--danger)' },
  btnMiniLink: { border: 'none', background: 'none', color: 'var(--teal-dark)', cursor: 'pointer', fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap' },
  clicable: { cursor: 'pointer', color: 'var(--teal-dark)', fontWeight: 600 },
  chipPendiente: { padding: '3px 10px', borderRadius: '999px', background: '#fef3c7', color: '#92400e', fontSize: '12px', fontWeight: 600 },
  chipPagada: { padding: '3px 10px', borderRadius: '999px', background: 'var(--teal-light)', color: 'var(--teal-dark)', fontSize: '12px', fontWeight: 600 },
  etiquetaChica: { display: 'block', fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '4px' },
  select: { padding: '8px 10px', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '14px', boxSizing: 'border-box' },
  selectChico: { padding: '6px 8px', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '13px' },
  // gridTemplateColumns viene de la clase CSS "pos-grid2" (globals.css),
  // que en celular pasa a una sola columna.
  grid2: { gap: '12px' },
  inputCantidad: { width: '80px', padding: '7px', borderRadius: '6px', border: '1px solid var(--border)' },
  cajaNuevoProveedor: { border: '1px dashed var(--border)', borderRadius: '8px', padding: '10px', marginTop: '4px' },
  dropdownBusqueda: {
    position: 'absolute',
    top: '100%',
    left: 0,
    right: 0,
    background: '#fff',
    border: '1px solid var(--border)',
    borderRadius: '8px',
    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
    zIndex: 20,
    maxHeight: '220px',
    overflowY: 'auto',
  },
  opcionBusqueda: { padding: '10px 12px', cursor: 'pointer', borderBottom: '1px solid var(--border)' },
  resumenFactura: { marginTop: '14px', borderTop: '1px solid var(--border)', paddingTop: '10px' },
  filaResumen: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0', fontSize: '14px' },
  overlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(0,0,0,0.4)',
    zIndex: 100,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '20px',
  },
  formCard: { background: '#fff', border: '1px solid var(--border)', padding: '20px', borderRadius: 'var(--radius)' },
  formModal: {
    width: '760px',
    maxWidth: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 12px 40px rgba(0,0,0,0.2)',
  },
  modalDetalle: {
    background: '#fff',
    border: '1px solid var(--border)',
    borderRadius: 'var(--radius)',
    padding: '20px',
    width: '480px',
    maxWidth: '100%',
    maxHeight: '90vh',
    overflowY: 'auto',
    boxShadow: '0 12px 40px rgba(0,0,0,0.2)',
  },
  btnCerrarModal: { border: 'none', background: 'none', cursor: 'pointer', fontSize: '16px', color: 'var(--text-secondary)' },
  filaDetalle: { display: 'flex', justifyContent: 'space-between', padding: '5px 0', fontSize: '14px', borderBottom: '1px solid var(--border)' },
};
