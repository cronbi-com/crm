import { lazy, Suspense } from 'react';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';

/**
 * Hakediş özelliğinin masaüstü girişi. Yalnız masaüstü kabuğunda yüklenir.
 * "Aylar" ekranının masaüstü görünümü ayrıdır.
 * Ay ve tek tutar ekranları şimdilik ortak sayfa bileşenlerini kullanır.
 * Her ekran ayrı iner. Başlık ve soru bu sırada hemen görünür.
 */
const AylarMasaustu = lazy(() =>
  import('./masaustu/AylarMasaustu').then((m) => ({ default: m.AylarMasaustu })),
);
const AySayfasi = lazy(() => import('./ay/AySayfasi').then((m) => ({ default: m.AySayfasi })));
const SatirSayfasi = lazy(() =>
  import('./satir/SatirSayfasi').then((m) => ({ default: m.SatirSayfasi })),
);

function Bekleme({ adresKimligi }: { adresKimligi: string }) {
  const { baslik, soru } = useAdresBasligi(adresKimligi);
  return <SayfaBasligi baslik={baslik} aciklama={soru} />;
}

export default function HakedisMasaustuSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const kimlik =
    adresKimligi === 'hakedis-ay' || adresKimligi === 'hakedis-satir'
      ? adresKimligi
      : 'hakedis-aylar';
  const Sayfa =
    kimlik === 'hakedis-ay' ? AySayfasi : kimlik === 'hakedis-satir' ? SatirSayfasi : AylarMasaustu;
  return (
    <Suspense fallback={<Bekleme adresKimligi={kimlik} />}>
      <Sayfa />
    </Suspense>
  );
}
