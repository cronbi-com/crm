import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const SenaryolarSayfasi = lazy(() => import('./SenaryolarSayfasi'));
const SenaryoSayfasi = lazy(() => import('./SenaryoSayfasi'));

/**
 * Senaryolar özelliği iki adresi çizer:
 * - `yonetim-senaryolar`: denenen senaryoların listesi,
 * - `yonetim-senaryo`: bir senaryonun sonucu.
 */
export default function YonetimSenaryolarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'yonetim-senaryo' ? (
        <SenaryoSayfasi adresKimligi={adresKimligi} />
      ) : (
        <SenaryolarSayfasi adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
