/**
 * Ortaklar ekranının kayıtlarına verilen AI bağlamı.
 * Konu yalnız kaydın adıdır. Tutar ya da gizli alan konuya yazılmaz.
 * Her alanın AI düğmesi bu bağlamla üç eylemi açar: açıklama, soru ve rapor.
 */
import type { TFunction } from 'i18next';
import type { AiBaglami } from '@/katalog/ai';
import { kayitAi } from '@/uygulama/hooks/useAsistanBaglami';

export function ortakAi(t: TFunction, kod: string, ad: string, veriZamani?: string): AiBaglami {
  return kayitAi('ortak', kod, t('yonetim-ortaklar:ai.ortak', { ad }), { veriZamani });
}

export function musteriAi(t: TFunction, kod: string, ad: string, veriZamani?: string): AiBaglami {
  return kayitAi('musteri', kod, t('yonetim-ortaklar:ai.musteri', { ad }), { veriZamani });
}

export function talepAi(t: TFunction, no: string, veriZamani?: string): AiBaglami {
  return kayitAi('odeme-talebi', no, t('yonetim-ortaklar:ai.talep', { no }), { veriZamani });
}

/**
 * Kural sürümünün bağlamı. Sunucuda kural sürümü için açıklama izi yoktur.
 * Bu yüzden eylemler soru ve rapordur. Raporun olup olmadığını sunucu söyler.
 */
export function kuralAi(t: TFunction, tur: string, turAdi: string, surum: number): AiBaglami {
  return kayitAi(
    'kural-surumu',
    `${tur}-${surum}`,
    t('yonetim-ortaklar:ai.kural', { tur: turAdi, surum }),
    { eylemler: ['sor', 'rapor'] },
  );
}

/**
 * Aynı kaydın bir bölümü için bağlam. Kayıt aynıdır, konu bölümün adını da söyler.
 * Böylece ekrandaki AI düğmelerinin erişilebilir adları birbirinden ayrılır.
 * Örnek: "Zeynep Doğan adlı çözüm ortağı için toplam hakediş".
 */
export function bolumAi(t: TFunction, ai: AiBaglami, bolum: string): AiBaglami {
  const kucuk = bolum.charAt(0).toLocaleLowerCase('tr') + bolum.slice(1);
  return { ...ai, konu: t('yonetim-ortaklar:ai.bolum', { konu: ai.konu, bolum: kucuk }) };
}

/**
 * Alanın içindeki tutar ya da etiket için bağlam. Kayıt aynıdır, eylem yoktur.
 * Alanın AI düğmesi bu kaydın eylemlerini zaten sunar. Böylece aynı kayıt iki kez odak almaz.
 */
export function yalnizBaglam(ai: AiBaglami): AiBaglami {
  return { ...ai, eylemler: [], yasakEylemler: [] };
}
