import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const SenaryolarMasaustu = lazy(() => import('./masaustu/SenaryolarMasaustu'));
const SenaryoMasaustu = lazy(() => import('./masaustu/SenaryoMasaustu'));

/**
 * Senaryolar özelliğinin masaüstü girişi. Yalnız masaüstü kabuğunda yüklenir.
 * - `yonetim-senaryolar`: denenen senaryoların tablosu,
 * - `yonetim-senaryo`: şimdiki kural ile taslağın yan yana karşılaştırması.
 */
export default function YonetimSenaryolarMasaustu({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'yonetim-senaryo' ? (
        <SenaryoMasaustu adresKimligi={adresKimligi} />
      ) : (
        <SenaryolarMasaustu adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
