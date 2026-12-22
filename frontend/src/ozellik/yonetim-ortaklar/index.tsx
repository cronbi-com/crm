import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const OrtaklarSayfasi = lazy(() => import('./OrtaklarSayfasi'));
const OrtakSayfasi = lazy(() => import('./OrtakSayfasi'));

/**
 * Ortaklar özelliği iki adresi çizer:
 * - `yonetim-ortaklar`: ortakların listesi ve süzgeçleri,
 * - `yonetim-ortak`: bir ortağın bilgileri, müşterileri ve aylık hakedişi.
 */
export default function YonetimOrtaklarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'yonetim-ortak' ? (
        <OrtakSayfasi adresKimligi={adresKimligi} />
      ) : (
        <OrtaklarSayfasi adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
