import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import BugunSayfasi from './gun/BugunSayfasi';

/**
 * "Bugün" ve Dashboard sayfalarının giriş dosyası.
 *
 * İki sayfa aynı özelliktedir. İkisi de aynı iş satırını ve aynı bağlantı çözümünü kullanır.
 * - `bugun` adresi "Bugün ne yapmalıyım?" sorusuna cevap verir.
 * - `dashboard` adresi "İş nasıl gidiyor?" sorusuna cevap verir.
 * Sayfalar tek dosyadır ve genişliğe kendileri uyar. Telefon ve masaüstü için ayrı dosya yoktur.
 * Dashboard grafik taşır. Bu yüzden kodu yalnız o sayfa açılınca indirilir.
 */
const DashboardSayfasi = lazy(() => import('./dashboard/DashboardSayfasi'));

export const DASHBOARD_KIMLIGI = 'dashboard';

export default function BugunOzelligi({ adresKimligi }: { adresKimligi: string }) {
  if (adresKimligi === DASHBOARD_KIMLIGI) {
    return (
      <Suspense fallback={<YukleniyorDurumu />}>
        <DashboardSayfasi adresKimligi={adresKimligi} />
      </Suspense>
    );
  }
  return <BugunSayfasi adresKimligi={adresKimligi} />;
}
