/**
 * CSV dosyasını satır listesine çevirir.
 *
 * Bu dosya yalnız çeviri yapar. Satırı doğrulamaz ve başlığı tanımaz. Doğrulamayı sunucu yapar.
 * Büyük dosyanın yalnız ilk satırları önizlemeye gider. Bu yüzden dosya tarayıcıda bölünür.
 */

/** Dosyanın metni. Eski Excel sürümleri Türkçe CSV dosyasını UTF-8 yerine windows-1254 ile yazar. */
export function csvMetni(baytlar: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(baytlar);
  } catch {
    return new TextDecoder('windows-1254').decode(baytlar);
  }
}

/** Sütunları ayıran işaret. İlk satırda en çok geçen işarettir. */
function ayiriciBul(metin: string): string {
  const ilkSatir = metin.split(/[\r\n]/, 1)[0] ?? '';
  const adet = (isaret: string) => ilkSatir.split(isaret).length;
  return [';', '\t', ','].reduce((onceki, x) => (adet(x) > adet(onceki) ? x : onceki));
}

/** Metni satırlara ve hücrelere böler. Tırnaklı hücreyi ve çift tırnağı tanır. Boş satır atılır. */
export function csvTablosu(metin: string): string[][] {
  const ham = metin.replace(/^\ufeff/, '');
  const ayirici = ayiriciBul(ham);
  const satirlar: string[][] = [];
  let satir: string[] = [];
  let hucre = '';
  let tirnakta = false;
  const satiriBitir = () => {
    satir.push(hucre);
    if (satir.some((h) => h.trim() !== '')) satirlar.push(satir);
    satir = [];
    hucre = '';
  };
  for (let i = 0; i < ham.length; i += 1) {
    const harf = ham.charAt(i);
    if (tirnakta) {
      if (harf !== '"') hucre += harf;
      else if (ham[i + 1] === '"') {
        hucre += '"';
        i += 1;
      } else tirnakta = false;
    } else if (harf === '"') tirnakta = true;
    else if (harf === ayirici) {
      satir.push(hucre);
      hucre = '';
    } else if (harf === '\n' || harf === '\r') {
      if (harf === '\r' && ham[i + 1] === '\n') i += 1;
      satiriBitir();
    } else hucre += harf;
  }
  if (hucre !== '' || satir.length > 0) satiriBitir();
  return satirlar;
}

export async function csvSatirlari(dosya: Blob): Promise<string[][]> {
  return csvTablosu(csvMetni(await dosya.arrayBuffer()));
}
