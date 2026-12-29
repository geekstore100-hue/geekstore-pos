'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Shell from '../../components/Shell';

const moneda = (n) => `$${Math.round(Number(n) || 0).toLocaleString('es-CO')}`;

// Pedidos que hacen los distribuidores desde el portal de mayoristas de
// la tienda online. Quedan como cotización pendiente — no tocan stock
// ni generan ninguna venta. Al abrir una se puede editar, imprimir y
// "Facturar": se revisa/ajusta y se guarda como venta del POS (descuenta
// inventario de la bodega elegida, por defecto Bodega Distribuidor).
export default function CotizacionesDistribuidorPage() {
  const [cotizaciones, setCotizaciones] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [filtro, setFiltro] = useState('pendiente');

  function cargar() {
    setCargando(true);
    fetch('/api/cotizaciones-distribuidor')
      .then((r) => r.json())
      .then((d) => setCotizaciones(d.cotizaciones || []))
      .finally(() => setCargando(false));
  }

  useEffect(() => { cargar(); }, []);

  const visibles = cotizaciones.filter((c) => filtro === 'todas' || c.estado === filtro);

  return (
    <Shell title="Pedidos de distribuidores">
      <div style={{ marginBottom: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {['pendiente', 'facturada', 'todas'].map((f) => (
          <button
            key={f}
            onClick={() => setFiltro(f)}
            style={{
              ...styles.filtro,
              ...(filtro === f ? styles.filtroActivo : {}),
            }}
          >
            {f === 'pendiente' ? `Pendientes${cotizaciones.some((c) => c.estado === 'pendiente') ? ` (${cotizaciones.filter((c) => c.estado === 'pendiente').length})` : ''}` : f === 'facturada' ? 'Facturadas' : 'Todas'}
          </button>
        ))}
      </div>

      {cargando ? (
        <p>Cargando…</p>
      ) : visibles.length === 0 ? (
        <p style={{ color: '#889' }}>No hay cotizaciones {filtro !== 'todas' ? `en estado "${filtro}"` : ''} todavía.</p>
      ) : (
        <>
        {/* Dic 2026: en celular, tarjetas con botones grandes. */}
        <div className="pos-solo-movil">
          {visibles.map((c) => (
            <Link key={c.id} href={`/cotizaciones-distribuidor/${c.id}`} style={styles.tarjeta}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                <strong style={{ color: 'var(--teal-dark, #0f766e)', fontSize: 15 }}>{c.numero}</strong>
                <span style={{ fontSize: 12, color: '#667' }}>{new Date(c.creado_en).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</span>
              </div>
              <div style={{ fontWeight: 600, fontSize: 15, marginTop: 4, color: 'var(--text)' }}>{c.distribuidor_nombre}</div>
              <div style={{ fontSize: 12, color: '#889' }}>C.C. {c.distribuidor_cedula} · {c.articulos} artículo{Number(c.articulos) === 1 ? '' : 's'}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 10 }}>
                <span style={{ ...styles.estado, ...(c.estado === 'facturada' ? styles.estadoOk : c.verificada_en ? styles.estadoVerificada : {}) }}>
                  {c.estado === 'facturada' ? `✓ Facturada${c.venta_id ? ` · venta #${c.venta_id}` : ''}` : c.verificada_en ? '✅ Verificada' : '⏳ Pendiente'}
                  {c.editada_en && c.estado === 'pendiente' ? ' · editada' : ''}
                </span>
                <strong style={{ fontSize: 17, color: 'var(--text)' }}>{moneda(c.total)}</strong>
              </div>
              <div style={styles.abrir}>{c.estado === 'pendiente' ? 'Abrir para verificar y facturar →' : 'Ver pedido →'}</div>
            </Link>
          ))}
        </div>
        <table className="pos-solo-escritorio" style={styles.tabla}>
          <thead>
            <tr>
              <th style={styles.th}>Número</th>
              <th style={styles.th}>Distribuidor</th>
              <th style={styles.th}>Artículos</th>
              <th style={styles.th}>Total</th>
              <th style={styles.th}>Fecha</th>
              <th style={styles.th}>Estado</th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((c) => (
              <tr key={c.id}>
                <td style={styles.td}>
                  <Link href={`/cotizaciones-distribuidor/${c.id}`} style={{ color: 'var(--teal, #0d9488)' }}>
                    {c.numero}
                  </Link>
                </td>
                <td style={styles.td}>{c.distribuidor_nombre} <span style={{ color: '#aab' }}>({c.distribuidor_cedula})</span></td>
                <td style={styles.td}>{c.articulos}</td>
                <td style={styles.td}>{moneda(c.total)}</td>
                <td style={styles.td}>{new Date(c.creado_en).toLocaleString('es-CO')}</td>
                <td style={styles.td}>
                  <span style={{ color: c.estado === 'facturada' ? '#067647' : '#b45309' }}>
                    {c.estado === 'facturada' ? '✓ Facturada' : '⏳ Pendiente'}
                  </span>
                  {c.venta_id ? <span style={{ color: '#667', fontSize: '0.8rem' }}> · venta #{c.venta_id}</span> : null}
                  {c.editada_en && c.estado === 'pendiente' ? <span style={{ color: '#667', fontSize: '0.8rem' }}> · editada</span> : null}
                  {c.verificada_en && c.estado === 'pendiente' ? <span style={{ color: '#067647', fontSize: '0.8rem', fontWeight: 600 }}> · ✅ verificada</span> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </>
      )}
    </Shell>
  );
}

const styles = {
  filtro: {
    padding: '6px 14px', borderRadius: 999, border: '1px solid #ddd', background: '#fff',
    fontSize: '0.85rem', cursor: 'pointer', color: '#667',
  },
  filtroActivo: {
    background: 'var(--teal-light, #ccfbf1)', color: 'var(--teal-dark, #0f766e)',
    borderColor: 'var(--teal, #0d9488)', fontWeight: 600,
  },
  tarjeta: { display: 'block', textDecoration: 'none', border: '1px solid var(--border, #e5e7eb)', borderRadius: 14, padding: 12, marginBottom: 10, background: '#fff' },
  estado: { padding: '4px 10px', borderRadius: 999, background: '#fff4e5', color: '#b45309', fontWeight: 700, fontSize: 12 },
  estadoOk: { background: '#e7f6ec', color: '#067647' },
  estadoVerificada: { background: '#e0f2fe', color: '#0369a1' },
  abrir: { marginTop: 10, padding: '10px', borderRadius: 10, background: 'var(--teal-light, #ccfbf1)', color: 'var(--teal-dark, #0f766e)', fontWeight: 700, fontSize: 14, textAlign: 'center' },
  tabla: { width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '2px solid #eee', color: '#667' },
  td: { padding: '8px 10px', borderBottom: '1px solid #f0f0f0' },
};
