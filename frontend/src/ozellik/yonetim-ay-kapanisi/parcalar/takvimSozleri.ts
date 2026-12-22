import type { TFunction } from 'i18next';
import { ay as ayMetni, sayi, tutar } from '@/uygulama/bicim';
import type { TakvimOlayi } from '../model';
import type { OlayKumesi, TakvimSuzgeci } from '../useTakvim';

/**
 * Takvim bölümünün sözleri. Telefon ve masaüstü aynı sözleri kullanır.
 * Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür.
 */

/** Olay kümesinin kısa adı. Etiketlerde ve süzgeçte görünür. */
export function kumeAdi(t: TFunction, kume: OlayKumesi): string {
  switch (kume) {
    case 'odeme':
      return t('yonetim-ay-kapanisi:takvim.kume.odeme');
    case 'kapanis':
      return t('yonetim-ay-kapanisi:takvim.kume.kapanis');
    case 'baglanti':
      return t('yonetim-ay-kapanisi:takvim.kume.baglanti');
  }
}

export function suzgecAdi(t: TFunction, suzgec: TakvimSuzgeci): string {
  return suzgec === 'hepsi' ? t('yonetim-ay-kapanisi:takvim.kume.hepsi') : kumeAdi(t, suzgec);
}

/** Olayın kısa başlığı. */
export function olayBasligi(t: TFunction, olay: TakvimOlayi): string {
  switch (olay.tur) {
    case 'odeme_gunu':
      return t('yonetim-ay-kapanisi:takvim.baslik.odeme');
    case 'ay_sonu':
      return t('yonetim-ay-kapanisi:takvim.baslik.aySonu');
    case 'kapanis_adimi':
      return t('yonetim-ay-kapanisi:takvim.baslik.kapanisAdimi');
    case 'kapanis_bekliyor':
      return t('yonetim-ay-kapanisi:takvim.baslik.kapanisBekliyor');
    case 'baglanti_bitisi':
      return t('yonetim-ay-kapanisi:takvim.baslik.baglanti');
  }
}

function kapanisAdimiSozu(t: TFunction, olay: TakvimOlayi, ay: string): string {
  const kisi = olay.kisi;
  switch (olay.kapanis_durumu) {
    case 'on_kapanis':
      return kisi
        ? t('yonetim-ay-kapanisi:takvim.olay.onKapanisKisi', { ay, kisi })
        : t('yonetim-ay-kapanisi:takvim.olay.onKapanisSistem', { ay });
    case 'onayli':
      return kisi
        ? t('yonetim-ay-kapanisi:takvim.olay.onayliKisi', { ay, kisi })
        : t('yonetim-ay-kapanisi:takvim.olay.onayliSistem', { ay });
    case 'odeme_talebi_acildi':
      return kisi
        ? t('yonetim-ay-kapanisi:takvim.olay.odemeTalebiKisi', { ay, kisi })
        : t('yonetim-ay-kapanisi:takvim.olay.odemeTalebiSistem', { ay });
    default:
      return t('yonetim-ay-kapanisi:takvim.olay.kapanisGenel', { ay });
  }
}

/** Olayın düz cümleleri. Her sayı bir cümlenin içinde durur. */
export function olayCumleleri(t: TFunction, olay: TakvimOlayi): string[] {
  const ay = olay.ilgili_ay ? ayMetni(olay.ilgili_ay) : '';
  switch (olay.tur) {
    case 'odeme_gunu': {
      const cumleler = [t('yonetim-ay-kapanisi:takvim.olay.odeme', { ay })];
      if (olay.tutar !== null && olay.ortak_sayisi !== null) {
        cumleler.push(
          t('yonetim-ay-kapanisi:takvim.olay.odemeTutari', {
            sayi: sayi(olay.ortak_sayisi),
            tutar: tutar(olay.tutar),
          }),
        );
      }
      return cumleler;
    }
    case 'ay_sonu':
      return [
        t('yonetim-ay-kapanisi:takvim.olay.aySonu', { ay }),
        t('yonetim-ay-kapanisi:takvim.olay.aySonuSonra'),
      ];
    case 'kapanis_adimi':
      return [kapanisAdimiSozu(t, olay, ay)];
    case 'kapanis_bekliyor':
      return [
        t('yonetim-ay-kapanisi:takvim.olay.kapanisBekliyor', { ay }),
        t('yonetim-ay-kapanisi:takvim.olay.kapanisBekliyorYer'),
      ];
    case 'baglanti_bitisi': {
      const sure = olay.takip_suresi;
      const sureMetni = !sure
        ? ''
        : sure.birim === 'gun'
          ? t('yonetim-ay-kapanisi:takvim.sure.gun', { sayi: sayi(sure.deger) })
          : t('yonetim-ay-kapanisi:takvim.sure.ay', { sayi: sayi(sure.deger) });
      return [
        sure
          ? t('yonetim-ay-kapanisi:takvim.olay.baglanti', {
              ortak: olay.ortak_kodu ?? '',
              sure: sureMetni,
            })
          : t('yonetim-ay-kapanisi:takvim.olay.baglantiSuresiz', { ortak: olay.ortak_kodu ?? '' }),
        t('yonetim-ay-kapanisi:takvim.olay.baglantiKodu', { kod: olay.baglanti_kodu ?? '' }),
      ];
    }
  }
}

/** Takvimin özet cümlesi. Olaylar sayılır. Tutar hesaplanmaz. */
export function takvimOzeti(
  t: TFunction,
  ay: string,
  olaySayisi: number,
  gunSayisi: number,
  suzgec: TakvimSuzgeci,
): string {
  const ayAdi = ayMetni(ay);
  if (olaySayisi === 0) {
    return suzgec === 'hepsi'
      ? t('yonetim-ay-kapanisi:takvim.ozet.bos', { ay: ayAdi })
      : t('yonetim-ay-kapanisi:takvim.ozet.bosSuzgec', { ay: ayAdi, kume: suzgecAdi(t, suzgec) });
  }
  return t('yonetim-ay-kapanisi:takvim.ozet.dolu', {
    ay: ayAdi,
    gun: sayi(gunSayisi),
    olay: sayi(olaySayisi),
  });
}
