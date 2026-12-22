import type { TFunction } from 'i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api';
import type { AiBaglami, AiEylemTuru, AiUretim } from '@/katalog/ai';
import { ay, tarih } from '@/uygulama/bicim';
import type { TakvimOlayi } from '../model';

/**
 * Ekrandaki tutarları sunucunun kuralları hesaplar.
 * Örnek veri açıksa tutarlar örnek sunucudan gelir. O zaman üretim "örnek" olur.
 */
export const VERI_URETIMI: AiUretim = ORNEK_VERI_ETKIN ? 'ornek' : 'kural';

/**
 * Ay kapanışının AI bağlamı. Kimlik ay kodudur, örneğin `2026-11`.
 * `eylemler` boş dizi ise kayıt yalnız ekran bağlamına girer.
 * Bu, alanın kendi AI düğmesi olduğunda içindeki tutar ve etiket için kullanılır.
 * Ayı kapatmak hiçbir AI eyleminde yoktur. Bu işi normal ekranda bir insan onaylar.
 */
export function ayKapanisiAi(
  t: TFunction,
  ayKodu: string,
  eylemler?: readonly AiEylemTuru[],
): AiBaglami {
  return {
    nesne: { tur: 'ay-kapanisi', kimlik: ayKodu },
    konu: t('aciklama:konu.ayKapanisi', { ay: ay(ayKodu) }),
    uretim: VERI_URETIMI,
    eylemler,
  };
}

/**
 * Bir farkın ortağının o ayki hakedişi. Kimlik `ORTAK-AY` olur.
 * Açıklama ucu bu kimlikten ortağın ayını bulur.
 */
export function farkAi(
  t: TFunction,
  ayKodu: string,
  ortak: { kod: string; ad: string },
): AiBaglami {
  return {
    nesne: { tur: 'hakedis-ayi', kimlik: `${ortak.kod}-${ayKodu}` },
    konu: t('aciklama:konu.ortakHakedisAyi', { ortak: ortak.ad, ay: ay(ayKodu) }),
    uretim: VERI_URETIMI,
  };
}

/**
 * Takvim olayının yalın adı. Tutar ada yazılmaz.
 * Aynı gündeki kapanış adımları adımın adıyla ayrılır. Diğer olaylarda ad olayın türü ve günüdür.
 */
function olayKonusu(t: TFunction, olay: TakvimOlayi, baslik: string): string {
  const ayAdi = olay.ilgili_ay ? ay(olay.ilgili_ay) : '';
  if (olay.tur === 'kapanis_adimi' && ayAdi) {
    switch (olay.kapanis_durumu) {
      case 'on_kapanis':
        return t('yonetim-ay-kapanisi:ai.adim.onKapanis', { ay: ayAdi });
      case 'onayli':
        return t('yonetim-ay-kapanisi:ai.adim.onayli', { ay: ayAdi });
      case 'odeme_talebi_acildi':
        return t('yonetim-ay-kapanisi:ai.adim.odemeTalebi', { ay: ayAdi });
      default:
        break;
    }
  }
  return t('yonetim-ay-kapanisi:ai.olayKonusu', { baslik, tarih: tarih(olay.tarih) });
}

/**
 * Takvim olayının asıl kaydı. Olayın kendi açıklaması yoktur.
 * Ayla ilgili olay o ayın kapanışına bağlanır. Bağlantı olayı bağlantının ortağına bağlanır.
 * Asıl kaydı olmayan olayda bağlam yoktur. O satırda AI düğmesi çizilmez.
 */
export function takvimOlayiAi(t: TFunction, olay: TakvimOlayi, baslik: string): AiBaglami | null {
  const konu = olayKonusu(t, olay, baslik);
  if (olay.ilgili_ay) {
    return { nesne: { tur: 'ay-kapanisi', kimlik: olay.ilgili_ay }, konu, uretim: VERI_URETIMI };
  }
  if (olay.ortak_kodu) {
    return { nesne: { tur: 'ortak', kimlik: olay.ortak_kodu }, konu, uretim: VERI_URETIMI };
  }
  return null;
}
