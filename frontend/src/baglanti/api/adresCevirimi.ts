import { API_KOKU } from './istemci';

/**
 * `/api/v1/<yol>` adresini sunucunun API biçimine çevirir.
 * Modül derlemesi ve uzak Sales Partner kipi bu dosyayı kullanır.
 */

/** Frappe tarafında REST yolunu karşılayan yöntem. */
export const FRAPPE_YONTEMI = 'sales_partner_core.rest.yonlendir';

export type ApiSecenegi =
  /** REST sunucusu. `taban` verilmezse `/api/v1` kullanılır. */
  | { tur: 'rest'; taban?: string }
  /** Frappe sunucusu. İstek tek bir Frappe yöntemine gider. */
  | { tur: 'frappe'; yontem?: string };

export function sondakiEgikCizgiyiAt(metin: string): string {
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
