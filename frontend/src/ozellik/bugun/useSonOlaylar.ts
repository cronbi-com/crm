import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import type { AiBaglami } from '@/katalog/ai';
import { ay, yuzde } from '@/uygulama/bicim';
import { hedefAi } from './ai';
import { useHareketlerSorgusu } from './model';
import type { Cumle } from './useBugun';

/**
 * "Bugün" ekranındaki son olaylar bölümünün görünüm modeli.
 * Sunucunun olaylarını cümlelere çevirir. Hesap yapmaz. Sıra sunucudan gelir.
 */

type Hareket = Sema<'Hareket'>;

export type OlayTuru = Sema<'HareketTuru'>;

export interface Olay {
  anahtar: string;
  tur: OlayTuru;
  /** Olayın kısa adı. Örneğin "Yeni müşteri". */
  baslik: string;
  /** "YYYY-AA-GG" biçiminde tarih. */
  tarih: string;
  cumleler: Cumle[];
  /** Olayın asıl kaydının AI bağlamı. Olayın AI düğmesi açıklama, soru ve raporu sunar. */
  ai?: AiBaglami;
}

export type SonOlaylarDurumu =
  | { durum: 'yukleniyor' }
  | { durum: 'hata'; tekrarDene: () => void }
  | { durum: 'hazir'; olaylar: Olay[] };

const TUTAR_YERI = '{{tutar}}';

function musteri(t: TFunction, h: Hareket): string {
  return h.musteri_adi ?? t('bugun:hareketler.gizliMusteri');
}

/** Tutar sunucudan gelmezse tutar yerine düz bir cümle yazılır. */
function tutarli(t: TFunction, kalip: string, deger: number | null | undefined): Cumle {
  if (deger === null || deger === undefined) return metin(t('bugun:olaylar.tutarYok'));
  return { tur: 'tutar', kalip, deger };
}

function metin(m: string): Cumle {
  return { tur: 'metin', metin: m };
}

/** Yönetim ekibine ortağın adı gelir. Ortak kendi olayını "siz" diliyle okur. */
function cumleler(t: TFunction, h: Hareket): Cumle[] {
  const ortak = h.ortak_adi ?? null;
  switch (h.tur) {
    case 'yeni_musteri':
      return [
        metin(
          ortak
            ? t('bugun:olaylar.yeniMusteriPersonel', { musteri: musteri(t, h), ortak })
            : t('bugun:olaylar.yeniMusteri', { musteri: musteri(t, h) }),
        ),
      ];
    case 'tahsilat':
      return [
        tutarli(
          t,
          t('bugun:olaylar.tahsilat', { musteri: musteri(t, h), tutar: TUTAR_YERI }),
          h.tutar,
        ),
      ];
    case 'seviye': {
      const seviye = h.seviye ?? 0;
      const ilk = ortak
        ? t('bugun:olaylar.seviyePersonel', { ortak, seviye })
        : t('bugun:olaylar.seviye', { seviye });
      const oran =
        h.oran === null || h.oran === undefined
          ? []
          : [
              metin(
                ortak
                  ? t('bugun:olaylar.oranPersonel', { oran: yuzde(h.oran) })
                  : t('bugun:olaylar.oran', { oran: yuzde(h.oran) }),
              ),
            ];
      return [metin(ilk), ...oran];
    }
    case 'odeme': {
      const ayMetni = h.ay ? ay(h.ay) : '';
      return [
        tutarli(
          t,
          ortak
            ? t('bugun:olaylar.odemePersonel', { ortak, ay: ayMetni, tutar: TUTAR_YERI })
            : t('bugun:olaylar.odeme', { ay: ayMetni, tutar: TUTAR_YERI }),
          h.tutar,
        ),
      ];
    }
  }
}

function baslik(t: TFunction, tur: OlayTuru): string {
  switch (tur) {
    case 'yeni_musteri':
      return t('bugun:olaylar.tur.yeniMusteri');
    case 'tahsilat':
      return t('bugun:olaylar.tur.tahsilat');
    case 'seviye':
      return t('bugun:olaylar.tur.seviye');
    case 'odeme':
      return t('bugun:olaylar.tur.odeme');
  }
}

/** Sunucunun olaylarını ekran satırlarına çevirir. */
export function olaylariKur(t: TFunction, hareketler: readonly Hareket[]): Olay[] {
  return hareketler.map((h) => ({
    anahtar: h.kimlik,
    tur: h.tur,
    baslik: baslik(t, h.tur),
    tarih: h.tarih,
    cumleler: cumleler(t, h),
    ai: hedefAi(t, h.kayit, { ortak: h.ortak_adi, musteri: h.musteri_adi, ay: h.ay }),
  }));
}

export function useSonOlaylar(): SonOlaylarDurumu {
  const { t } = useTranslation();
  const sorgu = useHareketlerSorgusu();
  if (sorgu.isPending) return { durum: 'yukleniyor' };
  if (sorgu.isError) return { durum: 'hata', tekrarDene: () => void sorgu.refetch() };
  return { durum: 'hazir', olaylar: olaylariKur(t, sorgu.data) };
}
