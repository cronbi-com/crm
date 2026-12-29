/**
 * Metni aramak ve karşılaştırmak için sadeleştirir: küçük harf, Türkçe işaret yok, yalnız harf ve rakam.
 * "istoc" ile "İSTOÇ" aynı olur. Sunucudaki `bolge.sade` aynı sonucu verir.
 */
export const sadeMetin = (metin: string | null | undefined): string =>
  (metin ?? '')
    .normalize('NFKD')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/\p{M}/gu, '')
    .replace(/[^0-9a-z]+/g, ' ')
    .trim();
