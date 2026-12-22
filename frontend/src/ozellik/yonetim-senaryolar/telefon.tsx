import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const SenaryolarTelefon = lazy(() => import('./telefon/SenaryolarTelefon'));
const SenaryoTelefon = lazy(() => import('./telefon/SenaryoTelefon'));

/**
 * Senaryolar özelliğinin telefon girişi. Yalnız telefon kabuğunda yüklenir.
 * - `yonetim-senaryolar`: denenen senaryoların kartları,
 * - `yonetim-senaryo`: şimdiki kural ile taslağın karşılaştırması.
 */
export default function YonetimSenaryolarTelefon({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'yonetim-senaryo' ? (
        <SenaryoTelefon adresKimligi={adresKimligi} />
      ) : (
        <SenaryolarTelefon adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
