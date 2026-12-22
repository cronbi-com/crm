/**
 * Modülün adres dönüşümleri. Bu dosya saf işlevlerden oluşur.
 *
 * İki ayrı dönüşüm vardır:
 * 1. API adresi: `/api/v1/<yol>` adresini ev sahibinin API biçimine çevirir.
 * 2. Sayfa adresi: tarayıcıdaki yolu modülün iç yoluna çevirir ve geri çevirir.
 *
 * Modülün ev sahibinde iki kökü olabilir:
 * - Satış takibi kökü. Örnek: `/panel/crm/adaylar` yolu `/crm/adaylar` olur.
 * - Ortaklık kökü. Örnek: `/panel/ortaklik/hakedis` yolu `/hakedis` olur.
 */

import { API_KOKU } from '@/baglanti/api/istemci';

/** Frappe tarafında REST yolunu karşılayan yöntem. */
export const FRAPPE_YONTEMI = 'sales_partner_core.rest.yonlendir';

/** Satış takibi (CRM) adreslerinin ortak ilk parçası. Adres tablosundaki yollar bununla başlar. */
export const MODUL_KOKU = '/crm';

/** Satış ortaklığı (hakediş) sayfalarının iç kökü. Uygulamanın "Bugün" ekranı bu adrestedir. */
export const ORTAKLIK_KOKU = '/';

/**
 * Modülün ev sahibindeki kök yolları.
 * Örnek: `{ crm: '/panel/crm', ortaklik: '/panel/ortaklik' }`.
 * `ortaklik` verilmezse modül yalnız satış takibi adreslerini çevirir.
 */
export interface ModulKokleri {
  crm: string;
  ortaklik?: string;
}

/** Tek metin verilirse satış takibi köküdür. */
export type KokSecenegi = string | ModulKokleri;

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

function kokleriCoz(kokler: KokSecenegi): { crm: string; ortaklik: string | null } {
  if (typeof kokler === 'string') return { crm: tabanYoluDuzenle(kokler), ortaklik: null };
  return {
    crm: tabanYoluDuzenle(kokler.crm),
    ortaklik: kokler.ortaklik === undefined ? null : tabanYoluDuzenle(kokler.ortaklik),
  };
}

/** Yol kökün kendisi mi ya da kökün altında mı? */
function kokAltinda(yol: string, kok: string): boolean {
  return yol === kok || yol.startsWith(`${kok}/`);
}

/** İç yol satış takibine mi ait? `/crm` ve `/crm/...` aittir. `/crm-eski` ait değildir. */
function crmYoluMu(icYolu: string): boolean {
  return kokAltinda(icYolu, MODUL_KOKU);
}

/**
 * Tarayıcıdaki yolu modülün iç yoluna çevirir.
 * Örnek: `/panel/crm/adaylar` yolu `/crm/adaylar` olur.
 * Örnek: `/panel/ortaklik/hakedis` yolu `/hakedis` olur. `/panel/ortaklik` yolu `/` olur.
 * Yol iki kökün de altında değilse `null` döner.
 * Satış takibi adresi ortaklık kökünün altında kabul edilmez. Her ekranın tek adresi vardır.
 */
export function icYol(disYol: string, kokler: KokSecenegi): string | null {
  const { crm, ortaklik } = kokleriCoz(kokler);
  if (disYol === crm || disYol === `${crm}/`) return MODUL_KOKU;
  if (disYol.startsWith(`${crm}/`)) return `${MODUL_KOKU}${disYol.slice(crm.length)}`;
  if (ortaklik === null) return null;
  if (disYol === ortaklik || disYol === `${ortaklik}/`) return ORTAKLIK_KOKU;
  if (!disYol.startsWith(`${ortaklik}/`)) return null;
  const ic = disYol.slice(ortaklik.length);
  return crmYoluMu(ic) ? null : ic;
}

/**
 * Modülün iç yolunu tarayıcıdaki yola çevirir.
 * Örnek: `/crm/adaylar` yolu `/panel/crm/adaylar` olur. `/hakedis` yolu `/panel/ortaklik/hakedis` olur.
 * Yol satış takibine ait değilse ve ortaklık kökü yoksa `null` döner.
 */
export function disYol(icYolu: string, kokler: KokSecenegi): string | null {
  const { crm, ortaklik } = kokleriCoz(kokler);
  if (icYolu === MODUL_KOKU) return crm || '/';
  if (icYolu.startsWith(`${MODUL_KOKU}/`)) return `${crm}${icYolu.slice(MODUL_KOKU.length)}`;
  if (ortaklik === null || !icYolu.startsWith('/')) return null;
  if (icYolu === ORTAKLIK_KOKU) return ortaklik || '/';
  return `${ortaklik}${icYolu}`;
}

/**
 * Yolu her durumda modülün bir kökünün altında tutar. Modül ev sahibinin bilmediği adrese gitmez.
 * - Yol zaten bir kökün altındaysa değişmez.
 * - Değilse yol iç yol sayılır ve doğru kökün altına alınır.
 *   Örnek: sunucunun verdiği `/hakedis/2026-11` kaynak adresi `/panel/ortaklik/hakedis/2026-11` olur.
 * - Ortaklık kökü yoksa satış takibi dışındaki yol satış takibi kökünün altında kalır.
 *   Modül o adreste "Sayfa bulunamadı" der.
 */
export function kapaliDisYol(yol: string, kokler: KokSecenegi): string {
  const { crm, ortaklik } = kokleriCoz(kokler);
  if (kokAltinda(yol, crm) || (ortaklik !== null && kokAltinda(yol, ortaklik))) return yol;
  const icYolu = yol.startsWith('/') ? yol : `/${yol}`;
  return disYol(icYolu, kokler) ?? (`${crm}${icYolu === '/' ? '' : icYolu}` || '/');
}
