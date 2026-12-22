import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const OrtaklarBolunmus = lazy(() => import('./masaustu/OrtaklarBolunmus'));

/**
 * Ortaklar özelliğinin masaüstü girişi. Yalnız masaüstü kabuğunda yüklenir.
 * İki adres de aynı bölünmüş görünümü çizer:
 * - `yonetim-ortaklar`: solda liste, sağda seçim bekleyen panel,
 * - `yonetim-ortak`: solda liste, sağda adresteki ortağın ayrıntısı.
 */
export default function YonetimOrtaklarMasaustu({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      <OrtaklarBolunmus key={adresKimligi} />
    </Suspense>
  );
}
