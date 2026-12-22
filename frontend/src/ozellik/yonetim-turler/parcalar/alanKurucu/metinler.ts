import type { TFunction } from 'i18next';
import type { AlanTaslagi, AlanTuru } from './alanlar';

/** Seçim kutusunda görünen tür adı, örneğin "Seçenek listesi". */
export function turEtiketi(t: TFunction, tur: AlanTuru): string {
  switch (tur) {
    case 'eposta':
      return t('yonetim-turler:alanKurucu.turler.eposta');
    case 'sayi':
      return t('yonetim-turler:alanKurucu.turler.sayi');
    case 'tamSayi':
      return t('yonetim-turler:alanKurucu.turler.tamSayi');
    case 'tarih':
      return t('yonetim-turler:alanKurucu.turler.tarih');
    case 'evetHayir':
      return t('yonetim-turler:alanKurucu.turler.evetHayir');
    case 'secenek':
      return t('yonetim-turler:alanKurucu.turler.secenek');
    default:
      return t('yonetim-turler:alanKurucu.turler.metin');
  }
}

/** Cümle içinde geçen tür adı, örneğin "seçenek listesi". */
function turCumleAdi(t: TFunction, tur: AlanTuru): string {
  switch (tur) {
    case 'eposta':
      return t('yonetim-turler:alanKurucu.turKucuk.eposta');
    case 'sayi':
      return t('yonetim-turler:alanKurucu.turKucuk.sayi');
    case 'tamSayi':
      return t('yonetim-turler:alanKurucu.turKucuk.tamSayi');
    case 'tarih':
      return t('yonetim-turler:alanKurucu.turKucuk.tarih');
    case 'evetHayir':
      return t('yonetim-turler:alanKurucu.turKucuk.evetHayir');
    case 'secenek':
      return t('yonetim-turler:alanKurucu.turKucuk.secenek');
    default:
      return t('yonetim-turler:alanKurucu.turKucuk.metin');
  }
}

/** Ortağın göreceği alanı tek cümleyle anlatır: "Salon: seçenek listesi (Büyük, Küçük), zorunlu." */
export function onizlemeCumlesi(t: TFunction, alan: AlanTaslagi): string {
  const baslik = alan.baslik.trim() || t('yonetim-turler:yeniTur.onizleme.basliksiz');
  const tur = turCumleAdi(t, alan.tur);
  const zorunluluk = alan.zorunlu
    ? t('yonetim-turler:yeniTur.onizleme.zorunlu')
    : t('yonetim-turler:yeniTur.onizleme.istegeBagli');
  if (alan.tur !== 'secenek') {
    return t('yonetim-turler:yeniTur.onizleme.satir', { baslik, tur, zorunluluk });
  }
  const adlar = alan.secenekler.map((s) => s.etiket.trim()).filter(Boolean);
  const secenekler = adlar.length
    ? adlar.join(', ')
    : t('yonetim-turler:yeniTur.onizleme.secenekYok');
  return t('yonetim-turler:yeniTur.onizleme.secenekli', { baslik, tur, secenekler, zorunluluk });
}
