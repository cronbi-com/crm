import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { KabukYerlesimi, useYerlesim, type Yerlesim } from '@/uygulama/hooks/useYerlesim';
import { KabukIskeleti } from './KabukIskeleti';
import './yuvaKayitlari';

/*
 * İki kabuk ayrı parçadır. Telefonda masaüstü kabuğu indirilmez.
 * Masaüstünde telefon kabuğu indirilmez.
 */
const MasaustuKabugu = lazy(() =>
  import('./MasaustuKabugu').then((m) => ({ default: m.MasaustuKabugu })),
);
const TelefonKabugu = lazy(() =>
  import('./TelefonKabugu').then((m) => ({ default: m.TelefonKabugu })),
);

/**
 * Kabuk seçici. Genişlik 1024 CSS pikselden azsa telefon kabuğu açılır.
 * İki kabuk aynı gezinme modelini ve aynı sayfa içeriğini kullanır.
 */
export function Kabuk({ children }: { children: ReactNode }) {
  const anlik = useYerlesim();
  const [sabit, sabitle] = useState<Yerlesim | null>(null);
  const yerlesim = sabit ?? anlik;
  const baglam = useMemo(() => ({ yerlesim, sabitle }), [yerlesim]);
  return (
    <KabukYerlesimi.Provider value={baglam}>
      <Suspense fallback={<KabukIskeleti />}>
        {yerlesim === 'masaustu' ? (
          <MasaustuKabugu>{children}</MasaustuKabugu>
        ) : (
          <TelefonKabugu>{children}</TelefonKabugu>
        )}
      </Suspense>
    </KabukYerlesimi.Provider>
  );
}
