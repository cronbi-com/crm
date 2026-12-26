/**
 * Destek ekranlarının ortak saf yardımcıları. Burada ağ isteği ve durum yoktur.
 * Sırayı, bekleyeni ve çözüm süresini sunucu verir. Burada yalnız ekran metni seçilir.
 */
import type { TFunction } from 'i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import { tarih } from '@/uygulama/bicim';
import type { Talep, TalepDurumu, TalepOnceligi } from '../sorgular';

export const TALEP_ETIKETI: Record<TalepDurumu, EtiketDurumu> = {
  acik: 'acik',
  yanitlandi: 'bekliyor',
  beklemede: 'taslak',
  cozuldu: 'onayli',
  kapali: 'kapandi',
};

const SLA_ETIKETI: Record<Talep['sla_durumu'], EtiketDurumu> = {
  gecti: 'uyari',
  yaklasiyor: 'bekliyor',
  zamaninda: 'acik',
  yok: 'kapandi',
};

export const ONCELIKLER: readonly TalepOnceligi[] = ['dusuk', 'orta', 'yuksek', 'acil'];
export const TALEP_DURUMLARI: readonly TalepDurumu[] = [
  'acik',
  'yanitlandi',
  'beklemede',
  'cozuldu',
  'kapali',
];

export function oncelikAdi(t: TFunction, oncelik: TalepOnceligi): string {
  switch (oncelik) {
    case 'dusuk':
      return t('crm:destek.oncelik.dusuk');
    case 'orta':
      return t('crm:destek.oncelik.orta');
    case 'yuksek':
      return t('crm:destek.oncelik.yuksek');
    case 'acil':
      return t('crm:destek.oncelik.acil');
  }
}

function bekleyenCumlesi(t: TFunction, bekleyen: Talep['bekleyen']): string {
  switch (bekleyen) {
    case 'biz':
      return t('crm:destek.bekleyen.biz');
    case 'musteri':
      return t('crm:destek.bekleyen.musteri');
    case 'yok':
      return t('crm:destek.bekleyen.yok');
  }
}

/** Zamanı gün ve saat olarak yazar. Saat sunucunun yazdığı yerel saattir. */
export function zamanCumlesi(t: TFunction, zaman: string): string {
  return t('crm:destek.talep.zaman', {
    tarih: tarih(zaman.slice(0, 10)),
    saat: zaman.slice(11, 16),
  });
}

/** Talebin ekranda gösterilen kartı. Listeler ve talep sayfası aynı kartı kullanır. */
export function talepKarti(t: TFunction, talep: Talep) {
  return {
    kod: talep.kod,
    adres: `/crm/destek/${talep.kod}`,
    konu: talep.konu,
    /** Seçim kutusunda okunan ad. Talebin adı konusudur. */
    ad: talep.konu,
    musteriAdi: talep.musteri_adi,
    musteriCumlesi: t('crm:destek.kart.musteri', { ad: talep.musteri_adi }),
    kurumAdi: talep.kurum_adi,
    durum: talep.durum,
    durumAdi: talep.durum_adi,
    etiket: TALEP_ETIKETI[talep.durum],
    oncelik: talep.oncelik,
    oncelikAdi: talep.oncelik_adi,
    kategoriAdi: talep.kategori_adi,
    slaCumlesi: talep.sla_cumlesi,
    slaEtiketi: SLA_ETIKETI[talep.sla_durumu],
    bekleyenCumlesi: bekleyenCumlesi(t, talep.bekleyen),
    sorumluKodu: talep.sorumlu_kodu,
    sorumluAdi: talep.sorumlu_adi,
    sorumluCumlesi: talep.sorumlu_adi
      ? t('crm:destek.kart.sorumlu', { ad: talep.sorumlu_adi })
      : t('crm:destek.kart.sorumluYok'),
    surum: talep.surum,
    /** Sunucudan gelen kayıt. Tablo sütunlarını buradan okur. */
    kayit: talep,
  };
}

export type TalepKarti = ReturnType<typeof talepKarti>;
