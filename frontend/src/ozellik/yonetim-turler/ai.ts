/**
 * Ortak türleri ekranının kayıtlarına verilen AI bağlamı.
 * Konu yalnız türün adı ve sürüm numarasıdır.
 * Tür ve kural sürümü için sunucuda açıklama izi yoktur. Bu yüzden eylemler soru ve rapordur.
 * Raporun olup olmadığını sunucu söyler. Rapor yoksa panel bunu sakin bir cümleyle söyler.
 */
import type { TFunction } from 'i18next';
import type { AiBaglami, AiEylemTuru } from '@/katalog/ai';
import { kayitAi } from '@/uygulama/hooks/useAsistanBaglami';

const EYLEMLER: readonly AiEylemTuru[] = ['sor', 'rapor'];

export function turAi(t: TFunction, kod: string, ad: string): AiBaglami {
  return kayitAi('ortak-turu', kod, t('yonetim-turler:ai.tur', { ad }), { eylemler: EYLEMLER });
}

/** Kural sürümünün bağlamı. Kimlik tür kodu ve sürüm numarasıdır. Konu türün adını söyler. */
export function surumAi(t: TFunction, tur: string, turAdi: string, surum: number): AiBaglami {
  return kayitAi(
    'kural-surumu',
    `${tur}-${surum}`,
    t('yonetim-turler:ai.surum', { tur: turAdi, surum }),
    { eylemler: EYLEMLER },
  );
}

/** Blok ve tür matrisinin bağlamı. Matris bütün türlerin kural bloklarını gösterir. */
export function matrisAi(t: TFunction): AiBaglami {
  return kayitAi('tur-matrisi', 'hepsi', t('yonetim-turler:ai.matris'), { eylemler: EYLEMLER });
}

/** İki türün karşılaştırmasının bağlamı. Kimlik iki türün kodudur. */
export function karsilastirmaAi(
  t: TFunction,
  sol: { kod: string; ad: string },
  sag: { kod: string; ad: string },
): AiBaglami {
  return kayitAi(
    'tur-karsilastirmasi',
    `${sol.kod}--${sag.kod}`,
    t('yonetim-turler:ai.karsilastirma', { sol: sol.ad, sag: sag.ad }),
    { eylemler: EYLEMLER },
  );
}

/**
 * Aynı kaydın bir bölümü için bağlam. Kayıt aynıdır, konu bölümün adını da söyler.
 * Böylece ekrandaki AI düğmelerinin erişilebilir adları birbirinden ayrılır.
 * Örnek: "Çözüm ortağı ortak türü için kota seviyeleri".
 */
export function bolumAi(t: TFunction, ai: AiBaglami, bolum: string): AiBaglami {
  const kucuk = bolum.charAt(0).toLocaleLowerCase('tr') + bolum.slice(1);
  return { ...ai, konu: t('yonetim-turler:ai.bolum', { konu: ai.konu, bolum: kucuk }) };
}

/**
 * Alanın içindeki etiket için bağlam. Kayıt aynıdır, eylem yoktur.
 * Alanın AI düğmesi bu kaydın eylemlerini zaten sunar. Böylece aynı kayıt iki kez odak almaz.
 */
export function yalnizBaglam(ai: AiBaglami): AiBaglami {
  return { ...ai, eylemler: [], yasakEylemler: [] };
}
