/**
 * Müşteriler ekranının kayıtlarına verilen AI bağlamı.
 * Konu yalnız kaydın adıdır. Tutar ya da gizli alan konuya yazılmaz.
 * Her alanın AI düğmesi bu bağlamla üç eylemi açar: açıklama, soru ve rapor.
 */
import type { TFunction } from 'i18next';
import type { AiBaglami } from '@/katalog/ai';
import { kayitAi } from '@/uygulama/hooks/useAsistanBaglami';

export function musteriAi(t: TFunction, kod: string, ad: string, veriZamani?: string): AiBaglami {
  return kayitAi('musteri', kod, t('musteriler:ai.musteri', { ad }), { veriZamani });
}

/** Müşteriyi getiren ortağın bağlamı. Yalnız yönetim ekibi ortak kaydını açar. */
export function ortakAi(t: TFunction, kod: string, ad: string): AiBaglami {
  return kayitAi('ortak', kod, t('musteriler:ai.ortak', { ad }));
}

/**
 * Listenin koyu özet bölümünün bağlamı. Konu özetin başlığıdır.
 * Sunucuda bu özet için açıklama izi yoktur. Bu yüzden eylemler soru ve rapordur.
 * Raporun olup olmadığını sunucu söyler.
 */
export function ozetAi(baslik: string, personel: boolean): AiBaglami {
  return kayitAi('musteri-ozeti', personel ? 'proje' : 'ortak', baslik, {
    eylemler: ['sor', 'rapor'],
  });
}

/**
 * Aynı kaydın bir bölümü için bağlam. Kayıt aynıdır, konu bölümün adını da söyler.
 * Böylece ekrandaki AI düğmelerinin erişilebilir adları birbirinden ayrılır.
 * Örnek: "Bulut Ayakkabı adlı müşteri için toplam ödeme".
 */
export function bolumAi(t: TFunction, ai: AiBaglami, bolum: string): AiBaglami {
  const kucuk = bolum.charAt(0).toLocaleLowerCase('tr') + bolum.slice(1);
  return { ...ai, konu: t('musteriler:ai.bolum', { konu: ai.konu, bolum: kucuk }) };
}

/**
 * Alanın içindeki tutar ya da etiket için bağlam. Kayıt aynıdır, eylem yoktur.
 * Alanın AI düğmesi bu kaydın eylemlerini zaten sunar. Böylece aynı kayıt iki kez odak almaz.
 */
export function yalnizBaglam(ai: AiBaglami): AiBaglami {
  return { ...ai, eylemler: [], yasakEylemler: [] };
}
