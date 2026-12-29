/** Bu boydan uzun ya da çok satırlı değer kısaltılır. Kısa değer olduğu gibi yazılır. */
const UZUN_DEGER = 140;
const COK_SATIR = 3;
/** Kısa hâlin en çok harfi. Telefonda yaklaşık beş satır tutar. */
const OZET_BOYU = 100;
/** Fark geç başlıyorsa özet, farktan bu kadar harf önce başlar. */
const FARK_ONCESI = 25;
/** Sözcük başı bu uzaklıkta aranır. Bulunmazsa yazı bulunduğu yerden kesilir. */
const SOZCUK_ARAMA = 20;

const uzunMu = (deger: string | null) =>
  deger !== null && (deger.length > UZUN_DEGER || deger.split('\n').length > COK_SATIR);
const tekSatir = (deger: string | null) => deger?.replace(/\s+/g, ' ').trim() ?? '';

/** İki metnin ilk farklı harfinin yeri. */
function farkYeri(a: string, b: string): number {
  const son = Math.min(a.length, b.length);
  for (let i = 0; i < son; i += 1) if (a[i] !== b[i]) return i;
  return son;
}

/** Özetin başladığı yer. Fark özetin içinde kalıyorsa metin baştan başlar. */
function ozetBasi(metin: string, fark: number): number {
  if (fark < OZET_BOYU / 2) return 0;
  const bas = fark - FARK_ONCESI;
  const bosluk = metin.lastIndexOf(' ', bas);
  return bosluk >= bas - SOZCUK_ARAMA ? bosluk + 1 : bas;
}

function kes(metin: string, bas: number): string {
  let son = Math.min(bas + OZET_BOYU, metin.length);
  if (son < metin.length) {
    const bosluk = metin.lastIndexOf(' ', son);
    if (bosluk >= son - SOZCUK_ARAMA) son = bosluk;
  }
  return `${bas > 0 ? '… ' : ''}${metin.slice(bas, son)}${son < metin.length ? ' …' : ''}`;
}

/** İki değer yalnız boşlukla ya da satır sonuyla mı ayrılıyor? Bu fark ekranda görünmez. */
export const yalnizBoslukDegisti = (eski: string | null, yeni: string | null) =>
  eski !== null && yeni !== null && eski !== yeni && tekSatir(eski) === tekSatir(yeni);

/**
 * Uzun değerlerin ekranda yazan kısa hâli. İki değer de kısaysa `null` döner.
 * Fark metnin sonundaysa iki özet de farkın yanından başlar. Yoksa iki özet aynı görünürdü.
 */
export function degerOzeti(
  eski: string | null,
  yeni: string | null,
): { eski: string | null; yeni: string | null } | null {
  if (!uzunMu(eski) && !uzunMu(yeni)) return null;
  const [a, b] = [tekSatir(eski), tekSatir(yeni)];
  const bas = a && b ? ozetBasi(a, farkYeri(a, b)) : 0;
  return { eski: a ? kes(a, bas) : null, yeni: b ? kes(b, bas) : null };
}
