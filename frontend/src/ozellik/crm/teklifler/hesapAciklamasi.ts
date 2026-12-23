/**
 * Teklif hesabının altındaki açıklama cümleleri. Tutarları sunucu hesaplar.
 * "Döviz kuru örnek değerdir" cümlesi yalnız örnek veriyle çalışırken yazar. Canlı sitede yazmaz.
 */
export function hesapAciklamalari(t: (anahtar: string) => string, ornekVeri: boolean): string[] {
  return [t('crm:teklif.hesapAciklama'), ...(ornekVeri ? [t('crm:teklif.kurOrnek')] : [])];
}
