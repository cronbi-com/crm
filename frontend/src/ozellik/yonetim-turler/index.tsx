import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const TurlerSayfasi = lazy(() => import('./TurlerSayfasi'));
const TurSayfasi = lazy(() => import('./TurSayfasi'));
const KuralSurumuSayfasi = lazy(() => import('./KuralSurumuSayfasi'));

/**
 * Ortak türleri özelliği üç adresi çizer:
 * - `yonetim-turler`: türlerin listesi ve yeni tür formu,
 * - `yonetim-tur`: bir türün bilgileri ve kural sürümleri,
 * - `yonetim-kural-surumu`: bir kural sürümü ve blokları.
 */
export default function YonetimTurlerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'yonetim-kural-surumu' ? (
        <KuralSurumuSayfasi adresKimligi={adresKimligi} />
      ) : adresKimligi === 'yonetim-tur' ? (
        <TurSayfasi adresKimligi={adresKimligi} />
      ) : (
        <TurlerSayfasi adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
