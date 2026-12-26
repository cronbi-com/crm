import { tarih } from '@/uygulama/bicim';
import { baglantiCoz, type BaglantiModeli } from '../ortak/baglanti';
import { useBugunSorgusu, type BolumKimligi } from './model';

/**
 * "Bugün" sayfasının görünüm modeli: gün başlığı ve bölümlerin yerleşimi.
 *
 * Hangi bölümün görüneceğine sunucu karar verir. Bu kanca yalnız yerleşimi seçer:
 * işler ana sütunda, gelenler ve para yan sütunda durur. Hesap yapmaz.
 */

export interface BolumTanimi {
  kimlik: BolumKimligi;
  baslik: string;
}

export interface BosGun {
  baslik: string;
  cumle: string;
  /** Sıradaki işi adıyla söyleyen cümle. Sırada iş yoksa `null`. */
  siradaki: string | null;
  baglanti: BaglantiModeli | null;
}

export type BugunModeli =
  | { durum: 'yukleniyor' }
  | { durum: 'hata'; tekrarDene: () => void }
  | {
      durum: 'hazir';
      /** "18 Kasım 2026 Çarşamba" biçiminde gün. */
      tarih: string;
      ozet: string;
      /** Sayfanın tek ana düğmesi. */
      anaEylem: BaglantiModeli | null;
      /** Kullanıcının yapacağı işler: "Önce bunlar" ve "Bugünün işleri". */
      anaSutun: BolumTanimi[];
      /** Kullanıcıya gelenler: bekleyenler, yeni gelenler ve para. */
      yanSutun: BolumTanimi[];
      /** İki sütun da doluysa doğrudur. Tek sütun doluysa sayfa tek sütun kalır. */
      ikiSutun: boolean;
      bosGun: BosGun | null;
    };

const ANA_SUTUN: readonly BolumKimligi[] = ['once', 'isler'];

/** `ekBolumler`: satırı ekranda tutulan bölümler. Son işi biten bölüm sunucudan gelmese de kalır. */
export function useBugun(ekBolumler: readonly BolumTanimi[] = []): BugunModeli {
  const sorgu = useBugunSorgusu();
  const veri = sorgu.data;
  // Hata yalnız gösterilecek veri yoksa çizilir. Arka plandaki yenileme hatası eldeki içeriği silmez.
  if (veri === undefined) {
    return sorgu.isError
      ? { durum: 'hata', tekrarDene: () => void sorgu.refetch() }
      : { durum: 'yukleniyor' };
  }
  const bolumler: BolumTanimi[] = [...veri.bolumler];
  for (const ek of ekBolumler) {
    if (!bolumler.some((b) => b.kimlik === ek.kimlik)) bolumler.push(ek);
  }
  const anaSutun = bolumler
    .filter((b) => ANA_SUTUN.includes(b.kimlik))
    .sort((x, y) => ANA_SUTUN.indexOf(x.kimlik) - ANA_SUTUN.indexOf(y.kimlik));
  const yanSutun = bolumler.filter((b) => !ANA_SUTUN.includes(b.kimlik));
  return {
    durum: 'hazir',
    tarih: tarih(veri.tarih),
    ozet: veri.ozet_cumlesi,
    anaEylem: baglantiCoz(veri.ana_eylem),
    anaSutun,
    yanSutun,
    ikiSutun: anaSutun.length > 0 && yanSutun.length > 0,
    bosGun: veri.bos_gun
      ? {
          baslik: veri.bos_gun.baslik,
          cumle: veri.bos_gun.cumle,
          siradaki: veri.bos_gun.siradaki_cumle,
          baglanti: baglantiCoz(veri.bos_gun.baglanti),
        }
      : null,
  };
}
