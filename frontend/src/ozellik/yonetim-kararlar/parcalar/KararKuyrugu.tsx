import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { useKararListesi } from '../model';
import stiller from './KararKuyrugu.module.css';

/** Kuyruğun gizlendiği ekranlar. Bu ekranlar kararları zaten gösterir. */
const GIZLI_EKRANLAR = new Set(['bugun', 'yonetim-kararlar']);

/**
 * Masaüstü kabuğunda her ekranın üstündeki açık şerit.
 * Personel rolüne bekleyen karar sayısını söyler ve kararlar ekranına götürür.
 */
export function KararKuyrugu() {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  const { kimlik } = useAktifAdres();
  const personel = oturum !== null && yonetimRoluMu(oturum.aktifRol);
  const gizli = kimlik === null || GIZLI_EKRANLAR.has(kimlik);
  const sorgu = useKararListesi({ etkin: personel && !gizli });
  const sayi = sorgu.data?.bekleyen_sayisi ?? 0;
  if (!personel || gizli || sorgu.isError || sayi === 0) {
    return null;
  }
  return (
    <aside className={stiller.serit} aria-label={t('yonetim-kararlar:kuyruk.etiket')}>
      <p className={stiller.cumle}>
        {t('yonetim-kararlar:kuyruk.bekleyenSayisi', { count: sayi })}
      </p>
      <Link to="/yonetim/kararlar" className={stiller.baglanti}>
        {t('yonetim-kararlar:kuyruk.baglanti')}
      </Link>
    </aside>
  );
}
