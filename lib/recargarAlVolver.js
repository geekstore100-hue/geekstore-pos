'use client';

// Dic 2026: las pantallas que cargan la lista de productos una sola vez
// (ajuste de inventario, traslados, facturas de compra) no veían un producto
// creado en OTRA pestaña mientras estaban abiertas. Con este hook la lista
// se vuelve a pedir cada vez que se regresa a la pestaña (o a la ventana),
// sin tocar lo que ya se está llenando en el formulario.

import { useEffect, useRef } from 'react';

export function useRecargarAlVolver(recargar, { cadaSegundos = 5 } = {}) {
  const ultima = useRef(Date.now());
  const fn = useRef(recargar);
  fn.current = recargar;

  useEffect(() => {
    function alVolver() {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - ultima.current < cadaSegundos * 1000) return;
      ultima.current = Date.now();
      Promise.resolve(fn.current()).catch(() => {});
    }
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alVolver);
    return () => {
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alVolver);
    };
  }, [cadaSegundos]);
}
