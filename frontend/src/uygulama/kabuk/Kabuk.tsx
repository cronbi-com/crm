import { lazy, Suspense, type ReactNode } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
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
  const yerlesim = useYerlesim();
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {yerlesim === 'masaustu' ? (
        <MasaustuKabugu>{children}</MasaustuKabugu>
      ) : (
        <TelefonKabugu>{children}</TelefonKabugu>
      )}
    </Suspense>
  );
}
