import { lazy, Suspense, useCallback, useMemo, useState, type ReactNode } from 'react';
import { useHizliKayitIzni } from '@/baglanti/saha';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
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
  const { kimlik } = useAktifAdres();
  const kayitEkrani = kimlik === 'crm-hizli-kayit';
  const yazabilir = useHizliKayitIzni(kayitEkrani);
  const hizliKayit = kayitEkrani && yazabilir;
  const ekran = useYerlesim();
  const [kayitYerlesimi, kayitYerlesimiSec] = useState(ekran);
  const [sabitler, setSabitler] = useState<readonly { deger: Yerlesim }[]>([]);
  // Her pencere yalnız kendi kaydını kaldırır. Öteki açık pencerenin yerleşimi değişmez.
  const sabitle = useCallback((deger: Yerlesim) => {
    const kayit = { deger };
    setSabitler((eski) => [...eski, kayit]);
    return () => setSabitler((eski) => eski.filter((x) => x !== kayit));
  }, []);

  // Kabuk veya sayfa değişirse açık form yeniden kurulur ve odak kaybolur.
  // Hızlı kayıttan çıkana kadar yüklü kabuk kalır. İnternet kesilse de form çalışır.
  if (!hizliKayit && kayitYerlesimi !== ekran) kayitYerlesimiSec(ekran);

  // Açık pencere de kendi yerleşimini sabitler (useYerlesimiKoru).
  const yerlesim = sabitler[0]?.deger ?? (hizliKayit ? kayitYerlesimi : ekran);
  const baglam = useMemo(() => ({ yerlesim, sabitle }), [yerlesim, sabitle]);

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
