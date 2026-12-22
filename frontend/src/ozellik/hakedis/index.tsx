import { lazy, Suspense } from 'react';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';

/**
 * Hakediş özelliğinin giriş noktası.
 * Üç adres aynı özelliği açar. Hangi ekranın çizileceğini adres kimliği seçer.
 * Her ekran ayrı iner. Başlık ve soru bu sırada hemen görünür.
 */
const AylarSayfasi = lazy(() =>
  import('./aylar/AylarSayfasi').then((m) => ({ default: m.AylarSayfasi })),
);
const AySayfasi = lazy(() => import('./ay/AySayfasi').then((m) => ({ default: m.AySayfasi })));
const SatirSayfasi = lazy(() =>
  import('./satir/SatirSayfasi').then((m) => ({ default: m.SatirSayfasi })),
);

function Bekleme({ adresKimligi }: { adresKimligi: string }) {
  const { baslik, soru } = useAdresBasligi(adresKimligi);
  return (
    <>
      <SayfaBasligi baslik={baslik} aciklama={soru} />
    </>
  );
}

export default function HakedisSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const kimlik =
    adresKimligi === 'hakedis-ay' || adresKimligi === 'hakedis-satir'
      ? adresKimligi
      : 'hakedis-aylar';
  const Sayfa =
    kimlik === 'hakedis-ay' ? AySayfasi : kimlik === 'hakedis-satir' ? SatirSayfasi : AylarSayfasi;
  return (
    <Suspense fallback={<Bekleme adresKimligi={kimlik} />}>
      <Sayfa />
    </Suspense>
  );
}
