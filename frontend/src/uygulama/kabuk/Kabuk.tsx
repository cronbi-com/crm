import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useHizliKayitIzni } from '@/baglanti/saha';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { SabitYerlesim, useYerlesim } from '@/uygulama/hooks/useYerlesim';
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
  const { kimlik } = useAktifAdres();
  const kayitEkrani = kimlik === 'crm-hizli-kayit';
  const yazabilir = useHizliKayitIzni(kayitEkrani);
  const hizliKayit = kayitEkrani && yazabilir;
  const ekran = useYerlesim();
  const [yerlesim, yerlesimiSec] = useState(ekran);

  // Kabuk veya sayfa değişirse açık form yeniden kurulur ve odak kaybolur.
  // Hızlı kayıttan çıkana kadar yüklü kabuk kalır. İnternet kesilse de form çalışır.
  if (!hizliKayit && yerlesim !== ekran) yerlesimiSec(ekran);

  return (
    <SabitYerlesim value={hizliKayit ? yerlesim : null}>
      <Suspense fallback={<KabukIskeleti />}>
        {yerlesim === 'masaustu' ? (
          <MasaustuKabugu>{children}</MasaustuKabugu>
        ) : (
          <TelefonKabugu>{children}</TelefonKabugu>
        )}
      </Suspense>
    </SabitYerlesim>
  );
}
