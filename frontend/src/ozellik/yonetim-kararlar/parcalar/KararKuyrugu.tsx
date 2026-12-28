import { AuditOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { hakedisGorurMu, useOturum, yonetimRoluMu } from '@/baglanti/oturum';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { useKararListesi } from '../model';
import stiller from './KararKuyrugu.module.css';

/** Kuyruğun gizlendiği ekranlar. Bu ekranlar kararları zaten gösterir. */
const GIZLI_EKRANLAR = new Set(['bugun', 'yonetim-kararlar']);

/**
 * Masaüstü kabuğunun üst çubuğundaki karar bağlantısı.
 * Personel rolüne bekleyen karar sayısını söyler ve kararlar ekranına götürür.
 * Gömülü modülde üst çubuk yoktur. Bağlantı orada sayfanın altında durur.
 * Sayfanın üstünde ayrı satır tutmaz. Üst çubuk darsa yalnız kısa söz görünür: "4 karar".
 */
export function KararKuyrugu() {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  const { kimlik } = useAktifAdres();
  const personel =
    oturum !== null && yonetimRoluMu(oturum.aktifRol) && hakedisGorurMu(oturum.aktifRol);
  const gizli = kimlik === null || GIZLI_EKRANLAR.has(kimlik);
  const sorgu = useKararListesi({ etkin: personel && !gizli });
  const sayi = sorgu.data?.bekleyen_sayisi ?? 0;
  if (!personel || gizli || sorgu.isError || sayi === 0) {
    return null;
  }
  return (
    <aside className={stiller.serit} aria-label={t('yonetim-kararlar:kuyruk.etiket')}>
      <Link
        to="/yonetim/kararlar"
        className={stiller.baglanti}
        title={t('yonetim-kararlar:kuyruk.baglanti')}
      >
        <AuditOutlined aria-hidden className={stiller.ikon} />
        <span className={stiller.uzun}>
          {t('yonetim-kararlar:kuyruk.bekleyenSayisi', { count: sayi })}
        </span>
        <span className={stiller.kisa} aria-hidden="true">
          {t('yonetim-kararlar:kuyruk.kisa', { count: sayi })}
        </span>
      </Link>
    </aside>
  );
}
