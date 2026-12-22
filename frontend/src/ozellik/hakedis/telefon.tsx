import { lazy, Suspense } from 'react';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';

/**
 * Hakediş özelliğinin telefon girişi. Yalnız telefon kabuğunda yüklenir.
 * "Aylar" ekranının telefon görünümü ayrıdır.
 * Ay ve tek tutar ekranları şimdilik ortak sayfa bileşenlerini kullanır.
 * Her ekran ayrı iner. Başlık ve soru bu sırada hemen görünür.
 */
const AylarTelefon = lazy(() =>
  import('./telefon/AylarTelefon').then((m) => ({ default: m.AylarTelefon })),
);
const AySayfasi = lazy(() => import('./ay/AySayfasi').then((m) => ({ default: m.AySayfasi })));
const SatirSayfasi = lazy(() =>
  import('./satir/SatirSayfasi').then((m) => ({ default: m.SatirSayfasi })),
);

function Bekleme({ adresKimligi }: { adresKimligi: string }) {
  const { baslik, soru } = useAdresBasligi(adresKimligi);
  return <SayfaBasligi baslik={baslik} aciklama={soru} />;
}

export default function HakedisTelefonSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const kimlik =
    adresKimligi === 'hakedis-ay' || adresKimligi === 'hakedis-satir'
      ? adresKimligi
      : 'hakedis-aylar';
  const Sayfa =
    kimlik === 'hakedis-ay' ? AySayfasi : kimlik === 'hakedis-satir' ? SatirSayfasi : AylarTelefon;
  return (
    <Suspense fallback={<Bekleme adresKimligi={kimlik} />}>
      <Sayfa />
    </Suspense>
  );
}
