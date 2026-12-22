/**
 * Modülün adres dönüşümleri. Bu dosya saf işlevlerden oluşur.
 *
 * İki ayrı dönüşüm vardır:
 * 1. API adresi: `/api/v1/<yol>` adresini ev sahibinin API biçimine çevirir.
 * 2. Sayfa adresi: tarayıcıdaki yolu modülün iç yoluna çevirir ve geri çevirir.
 */

import { API_KOKU } from '@/baglanti/api/istemci';

/** Frappe tarafında REST yolunu karşılayan yöntem. */
export const FRAPPE_YONTEMI = 'sales_partner_core.rest.yonlendir';

/** Modülün iç adreslerinin ortak ilk parçası. Adres tablosundaki yollar bununla başlar. */
export const MODUL_KOKU = '/crm';

export type ApiSecenegi =
  /** REST sunucusu. `taban` verilmezse `/api/v1` kullanılır. */
  | { tur: 'rest'; taban?: string }
  /** Frappe sunucusu. İstek tek bir Frappe yöntemine gider. */
  | { tur: 'frappe'; yontem?: string };

function sondakiEgikCizgiyiAt(metin: string): string {
  return metin.length > 1 ? metin.replace(/\/+$/, '') : metin;
}

/** Yol parçasını tek kez kodlar. Parça bozuk kodlanmışsa olduğu gibi kodlanır. */
function parcayiKodla(parca: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(parca));
  } catch {
    return encodeURIComponent(parca);
  }
}

/** Yolun API kökünden sonraki parçasını verir. Yol API kökünde değilse `null` döner. */
function apiYolu(yol: string): string | null {
  if (yol === API_KOKU) return '';
  return yol.startsWith(`${API_KOKU}/`) ? yol.slice(API_KOKU.length + 1) : null;
}

/**
 * API adresini seçilen sunucu biçimine çevirir. Yöntem ve gövde değişmez.
 *
 * Örnek (Frappe): `https://ornek.test/api/v1/crm/adaylar?durum=yeni` adresi
 * `https://ornek.test/api/method/sales_partner_core.rest.yonlendir?yol=crm/adaylar&durum=yeni` olur.
 * Adres API kökünde değilse aynen döner.
 */
export function apiAdresiniCevir(adres: string, api: ApiSecenegi): string {
  const hedef = new URL(adres);
  const yol = apiYolu(hedef.pathname);
  if (yol === null) return adres;

  if (api.tur === 'frappe') {
    const yontem = api.yontem ?? FRAPPE_YONTEMI;
    // Sunucu `yol` değerini bir kez çözer. Bu yüzden her parça önce çözülür, sonra bir kez kodlanır.
    const kodluYol = yol.split('/').map(parcayiKodla).join('/');
    const arama = hedef.search ? `&${hedef.search.slice(1)}` : '';
    return `${hedef.origin}/api/method/${yontem}?yol=${kodluYol}${arama}${hedef.hash}`;
  }

  const taban = sondakiEgikCizgiyiAt(api.taban ?? API_KOKU);
  if (taban === API_KOKU) return adres;
  const kok = /^https?:\/\//.test(taban) ? taban : `${hedef.origin}${taban}`;
  return `${kok}${yol ? `/${yol}` : ''}${hedef.search}${hedef.hash}`;
}

/** Taban yolu düzenler. Başa eğik çizgi ekler, sondaki eğik çizgiyi atar. */
export function tabanYoluDuzenle(tabanYol: string): string {
  const duzenli = sondakiEgikCizgiyiAt(`/${tabanYol.trim().replace(/^\/+/, '')}`);
  return duzenli === '/' ? '' : duzenli;
}

/**
 * Tarayıcıdaki yolu modülün iç yoluna çevirir.
 * Örnek: taban `/panel/crm` ise `/panel/crm/adaylar` yolu `/crm/adaylar` olur.
 * Yol tabanın altında değilse `null` döner.
 */
export function icYol(disYol: string, tabanYol: string): string | null {
  const taban = tabanYoluDuzenle(tabanYol);
  if (disYol === taban || disYol === `${taban}/`) return MODUL_KOKU;
  if (!disYol.startsWith(`${taban}/`)) return null;
  return `${MODUL_KOKU}${disYol.slice(taban.length)}`;
}

/**
 * Modülün iç yolunu tarayıcıdaki yola çevirir.
 * Örnek: taban `/panel/crm` ise `/crm/adaylar` yolu `/panel/crm/adaylar` olur.
 * Yol modülün iç yolu değilse `null` döner.
 */
export function disYol(icYolu: string, tabanYol: string): string | null {
  const taban = tabanYoluDuzenle(tabanYol);
  if (icYolu === MODUL_KOKU) return taban || '/';
  if (!icYolu.startsWith(`${MODUL_KOKU}/`)) return null;
  return `${taban}${icYolu.slice(MODUL_KOKU.length)}`;
}
