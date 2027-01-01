/** Daha kısa metin kodda ve telefonda aranmaz. Yoksa "a" araması bütün `ADY` kodlarını bulurdu. */
export const EN_KISA_KOD = 3;

/** Telefonun ülke kodu ve baştaki sıfır olmadan rakamları. "+90 (532) 111 22 33" ile "05321112233" aynıdır. */
export function telefonRakamlari(metin: string | null | undefined): string {
  const yazi = (metin ?? '').trim();
  let rakamlar = yazi.replace(/[^0-9]/g, '');
  let ulkeli = yazi.startsWith('+');
  if (rakamlar.startsWith('00')) {
    rakamlar = rakamlar.slice(2);
    ulkeli = true;
  }
  if (rakamlar.startsWith('90') && (ulkeli || rakamlar.length === 12)) return rakamlar.slice(2);
  return rakamlar.startsWith('0') ? rakamlar.slice(1) : rakamlar;
}

/** Tam eşleşmede ülke kodu korunur. Sunucuda aynı işi sayfalama.telefon_anahtari yapar. */
export function telefonAnahtari(metin: string): string {
  const yazi = metin
    .trim()
    .replace(/[\s()./-]/g, '')
    .replace(/^00/, '+');
  if (yazi.startsWith('+') && !yazi.startsWith('+90')) {
    if (/^\+[1-9]\d{6,14}$/.test(yazi)) return 'tel:' + yazi.slice(1);
  } else {
    const yerel = /^(?:\+?90(?:90)?)?0?((?:[2-5]|8(?=50|00))\d{9}|444\d{4})$/.exec(yazi);
    if (yerel) return 'tel:90' + yerel[1];
  }
  return 'metin:' + metin.trim().toLocaleLowerCase('tr');
}
