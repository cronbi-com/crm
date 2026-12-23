import type { TFunction } from 'i18next';
import { ORNEK_VERI_ETKIN } from '@/baglanti/api';
import {
  UCLU_EYLEMLER,
  type AiBaglami,
  type AiEylemTuru,
  type AiUretim,
  type AiYasakEylem,
} from '@/katalog/ai';
import { ay } from '@/uygulama/bicim';

/**
 * Ekrandaki tutarları sunucunun kuralları hesaplar. Yapay zekâ tutar üretmez.
 * Örnek veri açıksa tutarlar örnek sunucudan gelir. O zaman üretim "örnek" olur.
 */
export const VERI_URETIMI: AiUretim = ORNEK_VERI_ETKIN ? 'ornek' : 'kural';

/** Özet kayıtlarının açık eylemleri. Sunucuda özetin raporu vardır, açıklama izi yoktur. */
const OZET_EYLEMLERI: readonly AiEylemTuru[] = ['sor', 'rapor'];

/** Özetin kapalı eylemi. Çubuk bu eylemi kapalı gösterir ve nedeni yazar. */
function ozetinKapaliEylemleri(t: TFunction): AiYasakEylem[] {
  return [{ eylem: 'acikla', neden: t('odemeler:ai.ozetAciklamasiYok') }];
}

/**
 * Bir ödeme talebinin AI bağlamı. Kimlik talep numarasıdır. Tutar gönderilmez.
 * Sunucuda ödemenin hem açıklaması hem raporu vardır. Bu yüzden üç eylem de açıktır.
 * `veriZamani` cevabın geldiği andır.
 */
export function odemeAi(
  t: TFunction,
  odeme: { no: string; ay: string; ortakAdi: string },
  personel: boolean,
  ek: { veriZamani?: string } = {},
): AiBaglami {
  return {
    nesne: { tur: 'odeme', kimlik: odeme.no },
    konu: personel
      ? t('aciklama:konu.ortakOdeme', { ortak: odeme.ortakAdi, ay: ay(odeme.ay) })
      : t('aciklama:konu.odeme', { ay: ay(odeme.ay) }),
    uretim: VERI_URETIMI,
    veriZamani: ek.veriZamani,
    eylemler: UCLU_EYLEMLER,
  };
}

/**
 * Bu yıl yapılan ödemelerin özeti. Kimlik yıldır.
 * Sunucuda yıl özetinin raporu vardır, açıklama izi yoktur.
 * Bu yüzden soru ve rapor açıktır. Açıklama kapalıdır ve nedeni çubukta yazar.
 */
export function odemeYiliAi(t: TFunction, yil: number, veriZamani?: string): AiBaglami {
  return {
    nesne: { tur: 'odeme-yili', kimlik: String(yil) },
    konu: t('odemeler:ai.yilKonusu', { yil }),
    uretim: VERI_URETIMI,
    veriZamani,
    eylemler: OZET_EYLEMLERI,
    yasakEylemler: ozetinKapaliEylemleri(t),
  };
}

/**
 * Bir ayın ödeme taleplerinin özeti. Yönetim ekibinin cevap bölümü bunu taşır.
 * Kimlik sıradaki ödemenin hakediş ayıdır. Konu ayı açıkça söyler.
 * Sunucuda bu özetin raporu vardır, açıklama izi yoktur. Raporu yalnız yönetim ekibi açar.
 */
export function ayTalepleriAi(t: TFunction, ayKodu: string, veriZamani?: string): AiBaglami {
  return {
    nesne: { tur: 'odeme-ozeti', kimlik: ayKodu },
    konu: t('odemeler:ai.ayTalepleri', { ay: ay(ayKodu) }),
    uretim: VERI_URETIMI,
    veriZamani,
    eylemler: OZET_EYLEMLERI,
    yasakEylemler: ozetinKapaliEylemleri(t),
  };
}

/**
 * Kaydı olmayan parçanın bağlamı. Örneğin liste seçimi ve günün toplamı.
 * Parça yalnız verinin kaynağını ve zamanını taşır. AI eylemi sunmaz.
 */
export function kaynakAi(veriZamani: string | undefined): AiBaglami {
  return { uretim: VERI_URETIMI, veriZamani };
}

/**
 * Alanın içindeki tutar ya da etiket için bağlam. Kayıt aynıdır, eylem yoktur.
 * Alanın AI düğmesi bu kaydın eylemlerini zaten sunar. Böylece aynı kayıt iki kez odak almaz.
 */
export function yalnizBaglam(ai: AiBaglami): AiBaglami {
  return { ...ai, eylemler: [], yasakEylemler: [] };
}
