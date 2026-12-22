import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const TurlerTelefon = lazy(() => import('./telefon/TurlerTelefon'));
const TurTelefon = lazy(() => import('./telefon/TurTelefon'));
const KuralSurumuTelefon = lazy(() => import('./telefon/KuralSurumuTelefon'));

/**
 * Ortak türleri özelliğinin telefon girişi. Yalnız telefon kabuğunda yüklenir.
 * - `yonetim-turler`: tür kartları ve iki türün karşılaştırması,
 * - `yonetim-tur`: bir türün kuralları ve sürümleri,
 * - `yonetim-kural-surumu`: bir kural sürümü, blokları ve kota seviyeleri.
 */
export default function YonetimTurlerTelefon({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'yonetim-kural-surumu' ? (
        <KuralSurumuTelefon adresKimligi={adresKimligi} />
      ) : adresKimligi === 'yonetim-tur' ? (
        <TurTelefon adresKimligi={adresKimligi} />
      ) : (
        <TurlerTelefon adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
