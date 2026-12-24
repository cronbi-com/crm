import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useGecikme } from './useGecikme';
import stiller from './ortak.module.css';

/**
 * Bir bölümün yükleme durumu. İskelet yalnız cevap gecikirse görünür.
 * Bölüm yüklenirken yerini korur. Böylece altındaki içerik zıplamaz.
 */
export function BolumYukleniyor({ metin }: { metin: string }) {
  const gecikti = useGecikme(true);
  return (
    <div className={stiller.bekleme} aria-busy="true" data-durum="yukleniyor">
      {gecikti ? <YukleniyorDurumu metin={metin} /> : null}
    </div>
  );
}

/** Bir bölümün hata durumu. Öteki bölümler çalışmaya devam eder. */
export function BolumHatasi({
  baslik,
  aciklama,
  tekrarDene,
}: {
  baslik: string;
  aciklama: string;
  tekrarDene: () => void;
}) {
  return (
    <div className={stiller.hata} data-durum="hata">
      <HataDurumu baslik={baslik} aciklama={aciklama} tekrarDene={tekrarDene} />
    </div>
  );
}
