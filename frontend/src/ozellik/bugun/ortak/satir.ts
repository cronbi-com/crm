import type { TFunction } from 'i18next';
import type { Sema } from '@/baglanti/api';
import type { AiBaglami } from '@/katalog/ai';
import { telefonBaglantisi } from '@/uygulama/bicim';
import { kayitAi } from './ai';
import { baglantiCoz, type BaglantiModeli } from './baglanti';

export type SatirTuru = Sema<'BugunSatirTuru'>;
export type SatirVurgusu = Sema<'BugunSatirVurgusu'>;

/** Tek iş satırının ekran modeli. "Bugün" ve Dashboard sayfaları aynı satırı kullanır. */
export interface SatirModeli {
  anahtar: string;
  tur: SatirTuru;
  turAdi: string;
  /** İşin ne olduğu. */
  baslik: string;
  /** İşin ait olduğu kayıt. Kayıt yoksa `null`. */
  kayit: string | null;
  /** İşin sorumlusunu söyleyen cümle. Kullanıcı kendi işini görüyorsa `null`. */
  sorumlu: string | null;
  /** İşin durumunu söyleyen cümle. */
  durum: string;
  vurgu: SatirVurgusu;
  /** Saat sütununun metni. Bölüm saatli değilse `null`. */
  saat: string | null;
  /** Satırın tek bağlantısı. Adres çözülemezse `null`. */
  baglanti: BaglantiModeli | null;
  /** Satırdaki görev. Kullanıcı görevi satırdan bitirir ve erteler. Yazamayan kullanıcıda `null`. */
  gorev: Sema<'BugunSatirGorevi'> | null;
  /** Kaydı arayan `tel:` bağlantısı. Numara yoksa `null`. */
  ara: string | null;
  /** Satırın yapay zekâ bağlamı. Sunucu açıklanabilir kayıt vermediyse yoktur. */
  ai?: AiBaglami;
}

/**
 * Sunucunun satırını ekran modeline çevirir. Hesap yapmaz.
 * `saatli` doğruysa saatsiz işin saat sütununa "Gün içinde" yazılır. Böylece sütun hizalı kalır.
 */
export function satirModeli(
  satir: Sema<'BugunSatiri'>,
  t: TFunction,
  saatli: boolean,
): SatirModeli {
  return {
    anahtar: satir.anahtar,
    tur: satir.tur,
    turAdi: satir.tur_adi,
    baslik: satir.baslik,
    kayit: satir.kayit_adi,
    sorumlu: satir.sorumlu_cumlesi,
    durum: satir.durum_cumlesi,
    vurgu: satir.vurgu,
    saat: saatli ? (satir.saat ?? t('bugun:satir.gunIcinde')) : null,
    baglanti: baglantiCoz(satir.baglanti),
    gorev: satir.gorev,
    ara: telefonBaglantisi(satir.telefon),
    ai: kayitAi(satir.kayit, satir.baslik),
  };
}
