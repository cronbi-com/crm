/**
 * Vergi ekranının uyarı cümleleri. Mali müşavir uyarısı her zaman yazar.
 * "Bu oranlar örnek veridir" cümlesi yalnız örnek veriyle çalışırken yazar. Canlı sitede yazmaz.
 */
export function vergiUyarilari(t: (anahtar: string) => string, ornekVeri: boolean): string[] {
  return [t('yonetim-vergi:uyari.onay'), ...(ornekVeri ? [t('yonetim-vergi:uyari.ornek')] : [])];
}
