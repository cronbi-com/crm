import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const OrtaklarListesi = lazy(() => import('./telefon/OrtaklarListesi'));
const OrtakAyrintisi = lazy(() => import('./telefon/OrtakAyrintisi'));

/**
 * Ortaklar özelliğinin telefon girişi. Yalnız telefon kabuğunda yüklenir.
 * - `yonetim-ortaklar`: arama, süzgeç ve ortak kartları,
 * - `yonetim-ortak`: bir ortağın kartları ve sekmeleri.
 */
export default function YonetimOrtaklarTelefon({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'yonetim-ortak' ? (
        <OrtakAyrintisi adresKimligi={adresKimligi} />
      ) : (
        <OrtaklarListesi adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
