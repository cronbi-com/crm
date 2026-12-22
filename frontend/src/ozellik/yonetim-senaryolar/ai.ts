/**
 * Senaryolar ekranının kayıtlarına verilen AI bağlamı.
 * Konu yalnız senaryonun adıdır. Tutar konuya yazılmaz.
 * Senaryo bir benzetimdir. Açıklama bunu ayrıca söyler.
 */
import type { TFunction } from 'i18next';
import type { AiBaglami } from '@/katalog/ai';
import { kayitAi } from '@/uygulama/hooks/useAsistanBaglami';

export function senaryoAi(t: TFunction, no: string, baslik: string): AiBaglami {
  return kayitAi('senaryo', no, t('yonetim-senaryolar:ai.senaryo', { no, baslik }));
}

/**
 * Aynı senaryonun bir bölümü için bağlam. Kayıt aynıdır, konu bölümün adını da söyler.
 * Böylece ekrandaki AI düğmelerinin erişilebilir adları birbirinden ayrılır.
 * Örnek: "S-0001 numaralı senaryo: Kadrolu uzman prim oranı için kurallar".
 */
export function bolumAi(t: TFunction, ai: AiBaglami, bolum: string): AiBaglami {
  const kucuk = bolum.charAt(0).toLocaleLowerCase('tr') + bolum.slice(1);
  return { ...ai, konu: t('yonetim-senaryolar:ai.bolum', { konu: ai.konu, bolum: kucuk }) };
}

/**
 * Alanın içindeki tutar ya da satır için bağlam. Kayıt aynıdır, eylem yoktur.
 * Alanın AI düğmesi bu kaydın eylemlerini zaten sunar. Böylece aynı kayıt iki kez odak almaz.
 */
export function yalnizBaglam(ai: AiBaglami): AiBaglami {
  return { ...ai, eylemler: [], yasakEylemler: [] };
}
