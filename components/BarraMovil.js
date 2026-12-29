'use client';

// components/BarraMovil.js — barra de accesos fija abajo, solo en celular
// (dic 2026). Son las pantallas que Nelson más usa desde el celular:
// inventario, ajustes de inventario, cotizaciones y pedidos de
// distribuidores; "Más" abre el panel con todas las opciones (/inicio).
// En computador no se ve (ahí está la barra lateral).

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  {
    href: '/productos',
    label: 'Inventario',
    activo: (p) => p === '/productos' || p.startsWith('/productos/'),
    icono: <path d="M21 8 12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8" />,
  },
  {
    href: '/ajustes-inventario',
    label: 'Ajustes',
    activo: (p) => p.startsWith('/ajustes-inventario'),
    icono: <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />,
  },
  {
    href: '/cotizaciones',
    label: 'Cotizar',
    activo: (p) => p === '/cotizaciones' || (p.startsWith('/cotizaciones/') && !p.startsWith('/cotizaciones-distribuidor')),
    icono: <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" />,
  },
  {
    href: '/cotizaciones-distribuidor',
    label: 'Distribuidores',
    activo: (p) => p.startsWith('/cotizaciones-distribuidor') || p.startsWith('/distribuidores'),
    icono: <path d="M1 7h13v10H1zM14 10h4l3 3v4h-7M5.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17.5 20a2 2 0 1 0 0-4 2 2 0 0 0 0 4z" />,
  },
  {
    href: '/inicio',
    label: 'Más',
    activo: (p) => p === '/inicio',
    icono: <path d="M4 6h16M4 12h16M4 18h16" />,
  },
];

export default function BarraMovil() {
  const pathname = usePathname() || '';
  // Numerito de pedidos de distribuidores pendientes (solo en celular).
  const [pendientes, setPendientes] = useState(0);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia('(max-width: 768px)').matches) return;
    fetch('/api/cotizaciones-distribuidor/pendientes')
      .then((r) => r.json())
      .then((d) => setPendientes(Number(d.pendientes) || 0))
      .catch(() => {});
  }, [pathname]);
  return (
    <nav className="pos-barra-movil pos-no-imprimir" aria-label="Accesos rápidos">
      {ITEMS.map((it) => {
        const activo = it.activo(pathname);
        return (
          <Link key={it.href} href={it.href} className={activo ? 'activo' : ''} aria-current={activo ? 'page' : undefined}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {it.icono}
            </svg>
            <span>{it.label}</span>
            {it.href === '/cotizaciones-distribuidor' && pendientes > 0 ? <b className="pos-barra-movil-num">{pendientes > 9 ? '9+' : pendientes}</b> : null}
          </Link>
        );
      })}
    </nav>
  );
}
