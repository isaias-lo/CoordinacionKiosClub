import { Suspense } from 'react';
import { NuevaSolicitud } from '@/features/mantencion/tienda/NuevaSolicitud';

export const dynamic = 'force-dynamic';

export default function NuevaSolicitudPage() {
  // `useSearchParams` (el `?tienda=` de la pantalla de la tienda) necesita su Suspense.
  return (
    <Suspense fallback={null}>
      <NuevaSolicitud />
    </Suspense>
  );
}
