/** Kayıt türünün adı. Çeviri anahtarları düz yazılır. Böylece çeviri denetimi her anahtarı görür. */
export function kayitTurAdi(t: (anahtar: string) => string, tur: string): string {
  switch (tur) {
    case 'ortak':
      return t('asistan:niyet.kayitTur.ortak');
    case 'musteri':
      return t('asistan:niyet.kayitTur.musteri');
    case 'aday':
      return t('asistan:niyet.kayitTur.aday');
    case 'firsat':
      return t('asistan:niyet.kayitTur.firsat');
    case 'kisi':
      return t('asistan:niyet.kayitTur.kisi');
    case 'kurum':
      return t('asistan:niyet.kayitTur.kurum');
    case 'teklif':
      return t('asistan:niyet.kayitTur.teklif');
    case 'odeme':
      return t('asistan:niyet.kayitTur.odeme');
    case 'karar':
      return t('asistan:niyet.kayitTur.karar');
    default:
      return t('asistan:niyet.kayitTur.diger');
  }
}
