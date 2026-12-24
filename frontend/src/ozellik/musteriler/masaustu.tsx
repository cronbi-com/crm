import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const MusterilerBolunmus = lazy(() => import('./masaustu/MusterilerBolunmus'));

/**
 * Müşteriler özelliğinin masaüstü girişi. Yalnız masaüstü kabuğunda yüklenir.
 * İki adres de aynı bölünmüş görünümü çizer. Adres ikisi arasında değişince görünüm yeniden kurulmaz:
 * liste ve kaydırma yeri yerinde kalır, yalnız sağdaki panel değişir.
 * - `musteriler`: solda liste, sağda seçim bekleyen panel,
 * - `musteri`: solda liste, sağda adresteki müşterinin ayrıntısı.
 */
export default function MusterilerMasaustu() {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      <MusterilerBolunmus />
    </Suspense>
  );
}
