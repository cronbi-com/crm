/**
 * Ödeme talepleri ekranının alanlarına verilen AI bağlamı.
 * Talep satırının bağlamı görünüm modelindedir (`TalepSatiri.ai`).
 * Konu yalnız kaydın adıdır. Tutar ya da gizli alan konuya yazılmaz.
 */
import type { TFunction } from 'i18next';
import type { AiBaglami } from '@/katalog/ai';
import { kayitAi } from '@/uygulama/hooks/useAsistanBaglami';

/**
 * Ayın talep özetinin bağlamı. Kayıt ayın ödeme talepleridir.
 * Sunucuda bu özet için açıklama izi yoktur. Bu yüzden eylemler soru ve rapordur.
 * Raporun olup olmadığını sunucu söyler. Onayı her zaman bir insan verir.
 */
export function ozetAi(t: TFunction, ay: string, ayAdi: string): AiBaglami {
  return kayitAi('odeme-ozeti', ay, t('yonetim-odemeler:ai.ozet', { ay: ayAdi }), {
    eylemler: ['sor', 'rapor'],
  });
}

/**
 * Aynı kaydın bir bölümü için bağlam. Kayıt aynıdır, konu bölümün adını da söyler.
 * Böylece ekrandaki AI düğmelerinin erişilebilir adları birbirinden ayrılır.
 * Örnek: "Kasım 2026 ödeme talepleri için bekleyen toplam".
 */
export function bolumAi(t: TFunction, ai: AiBaglami, bolum: string): AiBaglami {
  const kucuk = bolum.charAt(0).toLocaleLowerCase('tr') + bolum.slice(1);
  return { ...ai, konu: t('yonetim-odemeler:ai.bolum', { konu: ai.konu, bolum: kucuk }) };
}

/**
 * Alanın içindeki tutar ya da etiket için bağlam. Kayıt aynıdır, eylem yoktur.
 * Alanın AI düğmesi bu kaydın eylemlerini zaten sunar. Böylece aynı kayıt iki kez odak almaz.
 */
export function yalnizBaglam(ai: AiBaglami): AiBaglami {
  return { ...ai, eylemler: [], yasakEylemler: [] };
}
