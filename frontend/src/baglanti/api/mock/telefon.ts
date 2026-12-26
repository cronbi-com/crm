/**
 * Ülke kodu yazılmamış Türkiye numarasını tamamlar. Kural backend'deki `crm/telefon.py` ile aynıdır.
 *
 * Yalnız kesin yazımlar tamamlanır: 10 hane, "0" ile 11 hane, "90" ile 12 hane ve "0090" ile 14 hane.
 * Öteki yazımlar tahmin edilmez.
 */
const YAZIM = /^(?:0090|90|0)?([2-58]\d{2})(\d{3})(\d{2})(\d{2})$/;
/** Excel sayı hücresini "5321234567.0" diye verebilir. */
const EXCEL_SAYISI = /^(\d{10}|\d{12})[.,]0+$/;

/** Tamamlanan numara: "+90 532 123 45 67". Numara tamamlanmadıysa `null` döner. */
export function turkiyeNumarasi(metin: string | null | undefined): string | null {
  const ham = (metin ?? '').trim();
  const bulunan = YAZIM.exec(EXCEL_SAYISI.exec(ham)?.[1] ?? ham.replace(/[\s()./-]+/g, ''));
  return bulunan ? `+90 ${bulunan.slice(1).join(' ')}` : null;
}

/** Karşılaştırma anahtarı. Aynı numaranın bütün yazımları aynı anahtarı verir. */
export function numaraAnahtari(metin: string | null | undefined): string {
  return (turkiyeNumarasi(metin) ?? metin ?? '').replace(/[^\d+]/g, '');
}

/** Frappe'nin telefon denetiminin örnek API'deki karşılığı. Numara ülke koduyla başlamalıdır. */
export function telefonGecerli(metin: string | null | undefined): boolean {
  if (!metin) return true;
  return /^\+(?:90(?:[2-58]\d{9}|444\d{4})|(?!90)[1-9]\d{7,14})$/.test(numaraAnahtari(metin));
}
