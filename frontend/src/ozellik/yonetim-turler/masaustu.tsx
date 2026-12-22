import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const TurlerMasaustu = lazy(() => import('./masaustu/TurlerMasaustu'));
const TurMasaustu = lazy(() => import('./masaustu/TurMasaustu'));
const KuralSurumuMasaustu = lazy(() => import('./masaustu/KuralSurumuMasaustu'));

/**
 * Ortak türleri özelliğinin masaüstü girişi. Yalnız masaüstü kabuğunda yüklenir.
 * - `yonetim-turler`: blok ve tür matrisi, tür tablosu ve iki türün karşılaştırması,
 * - `yonetim-tur`: bir türün bilgileri, geçerli kuralı ve sürümleri,
 * - `yonetim-kural-surumu`: bir kural sürümü, blokları ve yayın adımları.
 */
export default function YonetimTurlerMasaustu({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'yonetim-kural-surumu' ? (
        <KuralSurumuMasaustu adresKimligi={adresKimligi} />
      ) : adresKimligi === 'yonetim-tur' ? (
        <TurMasaustu adresKimligi={adresKimligi} />
      ) : (
        <TurlerMasaustu adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
